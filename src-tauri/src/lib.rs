mod agent;
mod ai_pool;
mod approval;
mod audit;
mod collections;
mod commands;
mod error;
mod events;
mod forward;
mod hello;
mod hostkey;
mod hosts;
mod identities;
mod known_hosts;
mod local_agent;
mod local_fs;
mod mcp;
mod model;
mod policy;
mod portable;
mod settings;
mod sftp;
mod skill;
mod snippets;
mod ssh;
mod ssh_config;
mod state;
mod terminal;
mod util;
mod vault;

use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex};

use tauri::Manager;

use crate::state::{AppState, McpInfo, Services};

const MCP_PORT: u16 = 4517;

// Bring the main window back from the tray (or a background second launch).
#[cfg(windows)]
fn set_taskbar_icon(w: &tauri::WebviewWindow) {
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::{HINSTANCE, HWND, LPARAM, WPARAM};
    use windows::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows::Win32::UI::WindowsAndMessaging::{LoadImageW, SendMessageW, ICON_BIG, IMAGE_ICON, LR_DEFAULTCOLOR, WM_SETICON};
    let Ok(hwnd) = w.hwnd() else {
        return;
    };
    unsafe {
        let Ok(module) = GetModuleHandleW(None) else {
            return;
        };
        let id = PCWSTR(32512usize as *const u16);
        if let Ok(icon) = LoadImageW(Some(HINSTANCE(module.0)), id, IMAGE_ICON, 64, 64, LR_DEFAULTCOLOR) {
            SendMessageW(HWND(hwnd.0 as _), WM_SETICON, Some(WPARAM(ICON_BIG as usize)), Some(LPARAM(icon.0 as isize)));
        }
    }
}

fn show_main(app: &tauri::AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn app_menu<R: tauri::Runtime>(app: &tauri::AppHandle<R>) -> tauri::Result<tauri::menu::Menu<R>> {
    use tauri::menu::{AboutMetadata, Menu, MenuItem, PredefinedMenuItem as P, Submenu};
    let item = |id: &str, text: &str, accel: Option<&str>| MenuItem::with_id(app, id, text, true, accel);
    let kestral = Submenu::with_items(
        app,
        "Kestral",
        true,
        &[
            &P::about(app, None, Some(AboutMetadata::default()))?,
            &P::separator(app)?,
            &item("menu_settings", "Settings…", Some("CmdOrCtrl+,"))?,
            &item("menu_lock", "Lock", Some("CmdOrCtrl+L"))?,
            &P::separator(app)?,
            &P::services(app, None)?,
            &P::separator(app)?,
            &P::hide(app, None)?,
            &P::hide_others(app, None)?,
            &P::show_all(app, None)?,
            &P::separator(app)?,
            &P::quit(app, None)?,
        ],
    )?;
    let file = Submenu::with_items(
        app,
        "File",
        true,
        &[
            &item("menu_new_tab", "New Tab", Some("CmdOrCtrl+T"))?,
            &item("menu_close_tab", "Close Tab", Some("CmdOrCtrl+W"))?,
        ],
    )?;
    let edit = Submenu::with_items(
        app,
        "Edit",
        true,
        &[
            &P::undo(app, None)?,
            &P::redo(app, None)?,
            &P::separator(app)?,
            &P::cut(app, None)?,
            &P::copy(app, None)?,
            &P::paste(app, None)?,
            &P::select_all(app, None)?,
        ],
    )?;
    let view = Submenu::with_items(
        app,
        "View",
        true,
        &[
            &item("menu_sidebar", "Toggle Sidebar", None)?,
            &item("menu_palette", "Command Palette", Some("CmdOrCtrl+K"))?,
            &P::separator(app)?,
            &P::fullscreen(app, None)?,
        ],
    )?;
    let window = Submenu::with_items(
        app,
        "Window",
        true,
        &[&P::minimize(app, None)?, &P::maximize(app, None)?, &P::separator(app)?, &P::close_window(app, None)?],
    )?;
    Menu::with_items(app, &[&kestral, &file, &edit, &view, &window])
}

#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn on_app_menu<R: tauri::Runtime>(app: &tauri::AppHandle<R>, e: tauri::menu::MenuEvent) {
    if e.id().as_ref().starts_with("menu_") {
        let _ = tauri::Emitter::emit(app, "menu", e.id().as_ref());
    }
}

fn ai_status_text(policy: &policy::PolicyEngine) -> String {
    if policy.status().active {
        "AI: on".to_string()
    } else {
        "AI: off".to_string()
    }
}

struct TrayAiItem(tauri::menu::MenuItem<tauri::Wry>);

// Push the current AI access state to the tray line immediately. Called the
// moment access is toggled so the tray never lags behind the app.
pub fn refresh_tray_ai(app: &tauri::AppHandle) {
    let (Some(item), Some(state)) = (app.try_state::<TrayAiItem>(), app.try_state::<AppState>())
    else {
        return;
    };
    let text = ai_status_text(&state.services.policy);
    let item = item.0.clone();
    let _ = app.run_on_main_thread(move || {
        let _ = item.set_text(text);
    });
}

fn kestral_data_dir() -> std::path::PathBuf {
    use std::path::PathBuf;
    if let Some(dir) = std::env::var_os("KESTRAL_DATA_DIR")
        .or_else(|| std::env::var_os("HELMSMAN_DATA_DIR"))
    {
        return PathBuf::from(dir);
    }
    let Some(home) = crate::util::home_dir() else {
        return PathBuf::from(".");
    };
    let dir = home.join(".kestral");
    let old = home.join(".helmsman");

    if !dir.exists() && old.exists() {
        match std::fs::rename(&old, &dir) {
            Ok(()) => tracing::info!(
                "Data directory migrated from {} to {}",
                old.display(),
                dir.display()
            ),
            Err(e) => {
                tracing::error!(
                    "Data directory {} could not be renamed to {}: {e}. \
                     Keeping the old directory.",
                    old.display(),
                    dir.display()
                );
                return old;
            }
        }
    }
    dir
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tracing_subscriber::fmt().try_init().ok();

    let builder = tauri::Builder::default();
    #[cfg(target_os = "macos")]
    let builder = builder.menu(app_menu).on_menu_event(on_app_menu);
    builder
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            show_main(app);
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_drag::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            // When "minimize to tray" is on, the close button hides the window
            // instead of quitting, so the MCP server keeps serving the AI in the
            // background. Picking Exit from the tray sets `quitting` first.
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if let Some(settings) =
                    window.app_handle().try_state::<Arc<settings::SettingsStore>>()
                {
                    if settings.minimize_to_tray.load(Ordering::SeqCst)
                        && !settings.quitting.load(Ordering::SeqCst)
                    {
                        api.prevent_close();
                        let _ = window.hide();
                    }
                }
            }
        })
        .setup(|app| {
            // From here on, first contact with an unknown host asks the user.
            hostkey::set_app(app.handle().clone());
            events::set_app(app.handle().clone());

            // Paint the loading window in the system's light/dark colour, so the
            // first frame before the webview renders is not a theme-mismatched
            // flash. The app defaults to following the system theme.
            if let Some(w) = app.get_webview_window("main") {
                let dark = w.theme().map(|t| t == tauri::Theme::Dark).unwrap_or(true);
                let color = if dark {
                    tauri::window::Color(17, 17, 17, 255)
                } else {
                    tauri::window::Color(250, 249, 245, 255)
                };
                let _ = w.set_background_color(Some(color));
                #[cfg(windows)]
                set_taskbar_icon(&w);
            }

            let base_dir = kestral_data_dir();
            let _ = std::fs::create_dir_all(&base_dir);
            util::restrict_dir(&base_dir);
            util::harden_dir(&base_dir);
            util::tidy_data_dir(&base_dir);

            let settings_store =
                Arc::new(settings::SettingsStore::load(base_dir.join("app_settings.json")));
            app.manage(settings_store);

            let vault_path = base_dir.join("vault.json");

            let vault = Arc::new(vault::Vault::new(vault_path));
            known_hosts::init(vault.clone());
            app.manage(hello::Hello::new(base_dir.join("hello.json")));
            let audit = Arc::new(audit::AuditLog::new(
                base_dir.join("audit.log"),
                vault.clone(),
            ));
            let hosts = Arc::new(hosts::HostStore::new(base_dir.join("hosts.json"), vault.clone()));
            let identities = Arc::new(identities::IdentityStore::new(vault.clone()));
            let services = Services {
                vault: vault.clone(),
                hosts: hosts.clone(),
                identities: identities.clone(),
                collections: Arc::new(collections::CollectionStore::new(vault.clone())),
                policy: Arc::new(policy::PolicyEngine::new(
                    base_dir.join("ai_state"),
                    base_dir.join("protected_paths.json"),
                    base_dir.join("ai_caps.json"),
                )),
                approval: Arc::new(approval::ApprovalBroker::new(app.handle().clone())),
                audit: audit.clone(),
                ssh: Arc::new(ssh::SshManager::new(audit.clone(), hosts, identities)),
                snippets: Arc::new(snippets::SnippetStore::new(
                    base_dir.join("snippets.json"),
                    vault.clone(),
                )),
                ai_pool: Arc::new(ai_pool::AiPool::default()),
            };
            {
                let pool = services.ai_pool.clone();
                let policy = services.policy.clone();
                tauri::async_runtime::spawn(async move {
                    loop {
                        tokio::time::sleep(std::time::Duration::from_secs(60)).await;
                        pool.prune(policy.is_active());
                    }
                });
            }

            let token_path = base_dir.join("mcp_token");
            let token = vault::load_or_create_token(&token_path);
            let bearer: mcp::Bearer = Arc::from(token);
            let mcp = McpInfo {
                url: format!("http://127.0.0.1:{MCP_PORT}/mcp"),
                running: false,
            };

            let ct = tokio_util::sync::CancellationToken::new();

            let services_for_mcp = services.clone();
            app.manage(AppState {
                services,
                mcp: Mutex::new(mcp),
                mcp_cancel: ct.clone(),
                mcp_token_path: token_path,
            });
            app.manage(terminal::Sessions::default());
            app.manage(sftp::SftpSessions::default());
            app.manage(sftp::Transfers::default());
            app.manage(forward::ForwardManager::default());

            let ai_item = tauri::menu::MenuItem::with_id(
                app,
                "tray_ai",
                ai_status_text(&app.state::<AppState>().services.policy),
                false,
                None::<&str>,
            )?;
            let separator = tauri::menu::PredefinedMenuItem::separator(app)?;
            let open_item =
                tauri::menu::MenuItem::with_id(app, "tray_open", "Open", true, None::<&str>)?;
            let quit_item =
                tauri::menu::MenuItem::with_id(app, "tray_quit", "Exit", true, None::<&str>)?;
            let tray_menu = tauri::menu::Menu::with_items(
                app,
                &[&ai_item, &separator, &open_item, &quit_item],
            )?;
            let _tray = tauri::tray::TrayIconBuilder::with_id("kestral-tray")
                .icon(app.default_window_icon().cloned().expect("window icon"))
                // On macOS the menu-bar icon must be a template: macOS then draws
                // the bird's silhouette from its alpha as a native monochrome
                // glyph instead of squeezing in the full-colour app icon. No-op
                // on Windows, where the tray keeps the colour icon.
                .icon_as_template(cfg!(target_os = "macos"))
                .tooltip("Kestral")
                .menu(&tray_menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "tray_open" => show_main(app),
                    "tray_quit" => {
                        if let Some(settings) = app.try_state::<Arc<settings::SettingsStore>>() {
                            settings.quitting.store(true, Ordering::SeqCst);
                        }
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let tauri::tray::TrayIconEvent::Click {
                        button: tauri::tray::MouseButton::Left,
                        button_state: tauri::tray::MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main(tray.app_handle());
                    }
                })
                .build(app)?;

            // Toggling AI access updates the tray line instantly (see
            // refresh_tray_ai in ai_enable/ai_disable). This poll is only the
            // safety net for changes with no command behind them: a timed
            // expiry, or the protected-path kill switch tripping.
            app.manage(TrayAiItem(ai_item.clone()));
            let tray_policy = app.state::<AppState>().services.policy.clone();
            let tray_ai_item = ai_item.clone();
            let tray_app = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let mut last = String::new();
                loop {
                    let text = ai_status_text(&tray_policy);
                    if text != last {
                        last = text.clone();
                        let item = tray_ai_item.clone();
                        let _ = tray_app.run_on_main_thread(move || {
                            let _ = item.set_text(text);
                        });
                    }
                    tokio::time::sleep(std::time::Duration::from_secs(2)).await;
                }
            });

            let mcp_handle = app.handle().clone();
            let reset_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                if let Err(e) = mcp::serve(mcp_handle, services_for_mcp, bearer, MCP_PORT, ct).await {
                    tracing::error!("MCP server stopped: {e}");
                }
                if let Some(state) = reset_handle.try_state::<AppState>() {
                    if let Ok(mut info) = state.mcp.lock() {
                        info.running = false;
                    }
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::vault_exists,
            commands::vault_status,
            commands::vault_create,
            commands::vault_unlock,
            commands::vault_lock,
            commands::vault_reset,
            commands::vault_change_master,
            commands::vault_export,
            commands::vault_import,
            commands::secret_put,
            commands::secret_list,
            commands::secret_delete,
            commands::secret_copy,
            hello::hello_status,
            hello::hello_enable,
            hello::hello_disable,
            hello::hello_unlock,
            commands::snippet_folder_list,
            commands::snippet_folder_add,
            commands::snippet_folder_rename,
            commands::snippet_folder_remove,
            commands::secret_reveal,
            commands::generate_key,
            commands::key_set_comment,
            commands::derive_pubkey,
            commands::decrypt_key,
            commands::export_private_key,
            commands::app_changelog,
            commands::drag_icon_path,
            commands::host_list,
            commands::host_test,
            commands::identity_list,
            commands::identity_add,
            commands::identity_update,
            commands::identity_remove,
            local_agent::local_agent_identities,
            commands::host_add,
            commands::host_update,
            commands::host_ack_ai_change,
            commands::host_remove,
            commands::host_set_policy,
            commands::host_set_file_policy,
            commands::ai_status,
            commands::ai_enable,
            commands::ai_disable,
            commands::ai_caps,
            commands::ai_set_caps,
            commands::ai_protected_list,
            commands::ai_set_protected,
            commands::approval_respond,
            commands::audit_list,
            commands::audit_since,
            commands::audit_user_command,
            commands::snippet_list,
            commands::snippet_add,
            commands::snippet_update,
            commands::snippet_mark_reviewed,
            commands::forward_mark_reviewed,
            commands::snippet_delete,
            commands::mcp_info,
            commands::install_skill,
            commands::uninstall_skill,
            commands::skill_installed,
            commands::data_warnings,
            commands::run_command_stream,
            commands::run_command_cancel,
            commands::forward_start,
            commands::forward_stop,
            commands::forward_active,
            commands::forward_stats,
            commands::sftp_open,
            commands::sftp_list,
            commands::sftp_download,
            commands::sftp_read_text,
            commands::sftp_write_text,
            commands::sftp_mkdir,
            commands::sftp_remove,
            commands::sftp_rename,
            commands::sftp_close,
            commands::sftp_transfer,
            commands::sftp_copy_remote,
            commands::sftp_cancel,
            terminal::ssh_open_shell,
            terminal::ssh_write,
            terminal::ssh_write_bytes,
            terminal::ssh_ping,
            terminal::ssh_resize,
            terminal::ssh_close,
            commands::data_dir,
            commands::settings_get,
            commands::settings_set_minimize_to_tray,
            commands::settings_set_onboarded,
            known_hosts::known_hosts_list,
            known_hosts::known_hosts_remove,
            known_hosts::known_hosts_forget,
            known_hosts::known_hosts_import,
            known_hosts::known_hosts_export,
            hostkey::hostkey_respond,
            hostkey::hostkey_pending,
            local_fs::local_home,
            local_fs::local_list,
            local_fs::local_mkdir,
            local_fs::local_remove,
            local_fs::local_rename,
            local_fs::local_read_text,
            local_fs::local_write_text,
            ssh_config::ssh_config_hosts,
        ])
        .build(tauri::generate_context!())
        .expect("error while running tauri application")
        .run(|app_handle, event| {
            if let tauri::RunEvent::ExitRequested { .. } = event {
                if let Some(state) = app_handle.try_state::<AppState>() {
                    state.mcp_cancel.cancel();
                }
            }
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen {
                has_visible_windows: false,
                ..
            } = event
            {
                if let Some(w) = app_handle.get_webview_window("main") {
                    let _ = w.show();
                    let _ = w.set_focus();
                }
            }
        });
}

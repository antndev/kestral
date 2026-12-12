# Changelog

All notable changes to Kestral are documented here. This project follows
[Keep a Changelog](https://keepachangelog.com) and semantic versioning.

## 0.2.54 - 2026-12-12

### Security
- AI access settings (on or off, allowed actions, protected paths) are stored encrypted in the vault instead of plain files in the data folder, so nothing with local file access can rewrite them. Existing settings move over on the first unlock.
- An AI session whose connection finishes after AI access was turned off is closed right away.
- Opening SFTP for a host the AI changed asks for the review even when a tab already shows that host.
- Export no longer leaves extra decrypted copies of the bundle in memory.

### Changed
- Port forwards start "Manually" or "When Kestral opens". "When the host connects" is gone; forwards that used it now start manually.
- Closing is animated like opening: log details and the Advanced section fold shut, dialogs, menus and toasts fade out. Toasts slide in.
- Detail and settings boxes have no outer border in the dark theme and quieter separators. The Start dropdown in a port forward lines up with the other values.
- Unlock and other primary buttons use a medium weight and a fine edge.
- Switches and buttons in Settings and AI access sit at the right edge.

### Fixed
- Import reuses a key or password that is already in the vault with the same value instead of adding a copy, and no longer duplicates an identity that exists under another name.
- Export stops with an error when hosts or snippets could not be read instead of writing an incomplete file.
- Importing from ~/.ssh/config takes the IdentityFile of the block that names the host over a global one.
- The audit log keeps every entry of the last 7 days, even after a flood of entries.
- SFTP downloads replace an existing file only after the new one is fully on disk. Folder downloads stop with an error on a name this computer cannot store instead of skipping it, and a cancelled folder transfer reports as cancelled.
- Copying a folder between two servers no longer skips names Windows could not store.
- An AI snippet edit no longer overwrites a change made at the same moment.
- Connecting right after saving a host in the editor uses the saved host.
- After renaming a key and changing its comment, the detail shows the new comment.

## 0.2.53 - 2026-12-11

### Security
- Locking the vault leaves fewer copies of secrets behind in memory: buffers that held decrypted keys and passwords are wiped before they are freed, and the key derivation wipes its working memory.

### Fixed
- Cancel also works while the shell is opening, not only while connecting.
- An MCP token file that cannot be read is no longer replaced, so the Claude Code connection keeps working after the problem is fixed.
- A new identity whose save fails no longer leaves its new password behind in the keychain.
- Renaming a key or password together with a new comment or value no longer writes the change under the old name first.

## 0.2.52 - 2026-12-11

### Security
- Saving a host in the editor no longer clears the review of a SOCKS forward the AI created.
- A server can no longer get agent signatures once you turn agent forwarding off, remove the key or lock the vault, even in a session that is already open.
- The protected path check no longer depends on when AI access is switched on, also covers paths reached through a symlink, and recognises more spellings in commands.
- Importing known hosts no longer trusts an old key when both lines are hashed.
- An AI change to a host or a port forward can no longer undo a change you made at the same moment.

### Fixed
- A folder download stops instead of overwriting a file whose name differs only in upper and lower case.
- Deleting a host keeps an SFTP tab that still has unsaved changes or running transfers.
- Choosing RSA for a new key suggests the matching name and no longer creates a key when you leave the form.
- Signing in gives up after two minutes instead of waiting forever, and stopping a forward no longer hangs when the network is gone.
- ProxyJump with several hops is imported as the whole chain.
- The AI review prompt also appears when the AI changed a jump host.
- Quick connect, the host key prompt and the AI approval prompt show the user name of a host's identity.
- Clicking a notification no longer saves and closes the form you are editing.
- A vault file that cannot be read is reported instead of offering to create a new vault.
- The audit log keeps every entry after a crash and writes delayed entries without a restart.
- The tray setting is saved safely and stays unchanged when saving fails.

## 0.2.51 - 2026-12-11

### Changed
- Buttons are calm tonal fills without borders, the primary one slightly stronger.
- Details of hosts, keys, snippets, forwards and known hosts show their facts in grouped boxes like Settings.
- Status is one round dot everywhere, red when a connection failed, instead of a warning sign or a red cross.
- An available update shows as a small dot on Settings and About instead of a badge in the title bar. A withdrawn release clears it.
- The keychain list sits exactly like every other list. Keys, Passwords and Identities switch without anything jumping, and the Agent tab is gone; the host editor shows the agent and its keys.
- Closing the window keeps Kestral in the tray by default, without asking first. Turn it off in Settings.
- Screens and lists appear instantly instead of rising from below.
- Every icon, cross, plus and spinner comes from one set, so the tab strip matches the rest of the app.
- The lock screen uses one calm weight for everything but the title.

### Fixed
- Opening a tab no longer lets the other tabs drop in from above.
- An SFTP tab shows the name and state of the server it actually shows.
- Search fields have a quiet clear button instead of the bright default one.
- No focus ring after creating a folder or clicking a list.
- Pageant that is installed but not running is reported as such.

## 0.2.50 - 2026-12-11

### Changed
- SFTP and the Agent tab of the keychain no longer show a "…" button when you hover a row. Right-click a row instead; in SFTP Delete, F2 and the menu key work as before.

### Fixed
- After you rename or add a key, the focus lands on its Edit button again.

## 0.2.49 - 2026-12-10

### Changed
- Known hosts uses the same list and detail layout as Hosts and Snippets. Select several entries with Ctrl or Cmd click and Shift click to remove them together. Import and export sit in the menu next to the search field.
- Log rows no longer show a "…" button. Right-click a row or open it to copy the command.

## 0.2.48 - 2026-12-10

### Changed
- Known hosts no longer shows a "…" button on the selected row. Select entries with their checkboxes to remove them, click a fingerprint to copy it, or right-click a row.

## 0.2.47 - 2026-12-10

### Changed
- AI access is built exactly like Settings, with its pages listed on the left: General, Hosts, Allowed actions, Protected paths and Claude Code.
- Settings and AI access keep their content centred when the sidebar is hidden.

## 0.2.46 - 2026-12-10

### Changed
- The sidebar no longer shows any AI status. AI access shows it in its own screen.
- Keys open as a calm view like passwords and identities, with Copy public key, Edit and more actions. Edit changes the name and the comment.
- Passwords can be renamed in their edit form. Hosts and identities that use them follow the new name.

## 0.2.45 - 2026-12-10

### Changed
- AI access is laid out like Settings, as plain rows without boxes, and stays centred when the sidebar is hidden.
- The sidebar shows AI access as on with its remaining time only, without the blinking dot.
- List icons stand on their own, a little larger, without the grey tile behind them.
- Search fields say what they search, like "Search hosts", and look the same everywhere.

### Fixed
- Tables in Known hosts, Logs and the Keychain agent tab run their lines from edge to edge.
- The Keychain tabs and the Known hosts and Logs toolbars line up with the lists below them.

## 0.2.44 - 2026-12-10

### Changed
- Keychain works like every other screen: keys, passwords and identities each have a list with the plus next to the filter, and new or edited items open as a form on the right instead of a popup.
- New key asks Generate or Import in the form itself.
- Passwords and identities show their details next to the list, with Copy password, Edit and where they are used.

### Fixed
- The password dots on the Windows lock screen now sit on the same height as the cursor.

## 0.2.43 - 2026-12-10

### Changed
- New items work the same everywhere: the plus next to the filter opens an empty form on the right, and the item only shows up in the list once you save it.
- A new snippet is no longer saved as "New snippet" right away; Cancel, or leaving the empty form, simply closes it.
- Keychain keys get the same plus next to the filter, with Generate key and Import key in its menu.
- Cancel and Save sit in the platform order in every form: Cancel first on macOS, Save first on Windows.

## 0.2.42 - 2026-12-10

### Removed
- Windows Hello unlock. On the first start Kestral deletes its Windows Hello key and the file that held the wrapped vault key; unlock with your master password.

## 0.2.41 - 2026-12-10

### Fixed
- The lock screen password field on macOS shows dots again instead of empty boxes.

## 0.2.40 - 2026-12-10

### Fixed
- The text cursor in the lock screen password field is as tall as the text again; the dots stay large through the font instead of a bigger font size.
- The plus for a new tab is drawn as heavy as the cross that closes a tab.

## 0.2.39 - 2026-12-10

### Changed
- Screens no longer repeat their name in a title bar; the sidebar already shows where you are.
- Hosts, Snippets and Port forwarding put the add button as a small plus next to the filter.
- Keychain, Known hosts and Logs keep their tools in one slim row at the top.
- Masked password dots on the lock screen are a little smaller.

## 0.2.38 - 2026-12-10

### Changed
- Grey text in the dark theme is neutral instead of slightly beige, so it matches the grey surfaces.
- Sidebar and Settings navigation show every label in full text colour; only the icon of an inactive item is dimmed.

## 0.2.37 - 2026-12-10

### Added
- Zoom the whole window with Ctrl plus and minus (Cmd on macOS), Ctrl 0 resets. Kestral remembers the size.
- On macOS the menu bar has Settings, Lock, New Tab, Close Tab, the sidebar and the command palette.

### Changed
- Dropdowns open as Kestral's own menu instead of the plain system list, with a check on the current choice.
- Connecting shows one spinner and a single line with the current step and its seconds.
- The lock screen is better proportioned: field and buttons share one height, the password dots are larger.
- A new host without a user name signs in as root.
- The accent colour is a calm petrol instead of orange.
- Text that was too faint in the light theme is darker.
- A failed tab, host or tunnel shows a mark instead of only a red colour, and screen readers hear the state.
- Spinners keep turning, slower, when the system asks for reduced motion.
- Export and Import buttons in Keychain and Known hosts drop the trailing dots.

### Fixed
- A stray dot at the end of every row in Logs.

## 0.2.36 - 2026-11-10

### Fixed
- The connecting spinners really turn now. The installed app blocked the styles React adds at runtime, so their animation never existed there. The same hid the shake on a wrong password and the hover on the lock screen links.

## 0.2.35 - 2026-11-10

### Changed
- Settings buttons drop the trailing dots: Change, Export, Import, Reset.

## 0.2.34 - 2026-11-10

### Changed
- Connecting looks alive: a clearer spinner, and the step you are waiting on counts the seconds. The steps no longer repeat "Connecting to" under the title.
- Errors say what happened in plain words: a server that does not answer, a port that refuses, a name that does not exist.
- A host with several addresses tries them side by side, so a dead IPv6 route no longer costs the whole timeout before IPv4 gets a turn.
- Cancel while connecting closes the tab or pane, instead of leaving an empty one behind. A session that already had a shell keeps its scrollback.
- A host given as an IP address skips the lookup step, since there is nothing to look up.
- One font for everything you read: addresses, users and messages use the app font. Monospace stays for commands, scripts, keys, fingerprints and paths.
- Section headings in the host, snippet and port forward details stand out from the rows below them.
- The close button under a failed connection says "Close tab" when the pane is the only one.

## 0.2.33 - 2026-11-10

### Fixed
- An upload no longer hangs for good when the connection drops in the middle. It ends with an error, Cancel works, and the transfers queued behind it start.
- Large uploads to slow storage and downloads over a slow line no longer fail after 10 seconds without an answer. Transfers now wait up to two minutes.
- A socket or device inside a remote folder shows as a file, not as a folder, and a folder download or copy skips it instead of stopping.
- The exit code of a session shows on servers that send it after the end of output, such as Dropbear.
- A save error in the host form shows next to the buttons instead of out of sight at the end of the form.
- Enter in the address field splits user, host and port the same way leaving the field does.
- Switching a port forward on while its form has unsaved changes saves first, so the tunnel starts with the new values.
- The snippets screen picks up snippets the AI adds or changes while Kestral is in front.
- Creating the first host no longer shows "No matching hosts" next to the form.
- Log entries open again after you selected text in another entry.
- The connected time in the status bar counts for the pane in focus, and a pane no longer flashes again after a split.
- Buttons and error lines in the replace key, snippet folder and key passphrase dialogs keep their size.

## 0.2.32 - 2026-11-10

### Added
- A way out of a forgotten master password: "Forgot password?" on the lock screen resets Kestral. It asks twice before it deletes the vault with every host, key, password, snippet and port forward. The same reset is in Settings under Vault and security.
- Export and import let you choose what goes along: hosts with the keychain, snippets, settings.
- Settings can travel in an export: appearance, terminal and AI options.

### Changed
- An import brings hosts over the way they were exported, with their port forwards and autostart, agent forwarding and AI rules. Before, these were switched off on import. A host you already have gains the port forwards it lacks.
- Imported snippets keep their targets when the hosts are there, and no longer ask for a review first.
- Notes in Settings such as "Exported to" go away after a few seconds.
- The buttons in Settings have one width.

### Fixed
- A second copy of Kestral with its own data folder no longer removes the Windows Hello key of the first one.

## 0.2.31 - 2026-11-10

### Changed
- Keychain has its own Passwords tab next to Keys and Identities, so passwords no longer sit under Identities. Each tab adds new items from the same place at the top right.
- The main buttons at the top of every screen have one width and line up on the right.

## 0.2.30 - 2026-11-09

### Fixed
- The hover highlight of an inactive tab sits centred in the title bar, the same height as the other buttons there, with room to the active tab. The divider between tabs is centred as well.

## 0.2.29 - 2026-11-09

### Changed
- Forms save on their own: leaving a host, snippet, port forward, identity or password form by any route keeps your changes. Only Cancel discards. A form with an error stays open.
- Tabs have one width, so a split tab that switches its title no longer moves the other tabs.
- The title bar is back to one line for plus, lock and window buttons, with the same small gap above and beside the tabs.

## 0.2.28 - 2026-11-09

### Changed
- Selected items get brighter instead of bold, so nothing shifts when you click. Tabs keep their width.
- The tab strip has even spacing, and everything in it sits on one line.
- Dragging a tab no longer switches to it, so you can drop it onto the open tab to split.
- An AI change of a host's address keeps its port forwards; they wait for your review.
- README and SECURITY describe the app as it is today.

### Fixed
- AI access could turn itself back on right after you switched it off while changing the duration.
- A password typed before the sudo prompt appeared could end up in the audit log.
- Test connection now respects the review of hosts the AI changed, including jump hosts.
- Protected paths with a leading slash could be reached with ../ over SFTP.
- Saving a file over SFTP keeps its owner.
- Copying a folder into itself on the same host is refused.
- New file no longer replaces a file that appeared on the server meanwhile.
- Remote folder links can be downloaded and copied.
- The host editor no longer drops port forwards added while it was open.
- Copy address uses the user of the host's identity.
- Ctrl+L keeps multi-line prompts intact.
- Alt+Shift+D no longer splits a pane behind an open dialog.
- Windows Hello errors are shown on the lock screen.
- Reconnect shows the real reason it failed and no longer takes focus from dialogs.
- Terminals get their fast renderer back after the browser dropped it.
- Connecting tries every address of a host with its own timeout, so a blocked IPv6 no longer hides IPv4.
- Stopping a remote port forward no longer hangs on a dead connection.
- Settings that fail to save report an error instead of reverting after a restart.
- Hosts and snippets can no longer be overwritten while the vault is still loading.
- Imported identities with a clashing name get " (imported)" added.

## 0.2.27 - 2026-11-07

### Changed
- Title bar, sidebar, content and terminal share one background colour.

## 0.2.26 - 2026-11-07

### Added
- The AI can create and change port forwards when you allow it in AI access. They never start on their own: starting one opens a review of where it listens and where it leads.

## 0.2.25 - 2026-11-07

### Changed
- Updates live in Settings, About. The Update badge in the title bar opens it, the update popup is gone.
- The Update now button shows the download progress itself, the status line stays calm.

## 0.2.24 - 2026-11-07

### Fixed
- Checking for updates in Settings keeps the current status line until the check is done, only the button shows Checking.

## 0.2.23 - 2026-11-07

### Changed
- Calmer type: fewer font sizes and lighter weights, bold only for titles.
- Buttons, fields, rows and bars share one size grid, so equal things are equal.
- Hosts and snippets the AI changed no longer show an "AI" label. You still confirm them before they connect or run.

## 0.2.22 - 2026-10-16

### Fixed
- On the lock screen the app name lines up with the bird.

## 0.2.21 - 2026-10-16

### Changed
- Windows uses its own Segoe UI Variable font again instead of Inter.

## 0.2.20 - 2026-10-16

### Changed
- The lock screen shows the Kestral bird next to the app name in the title bar, top left on Windows and top right on macOS.
- Unlock sits right under the password field. A wrong password shakes the field and marks it red, and Caps Lock shows as a small symbol inside the field.
- Windows and Linux use Inter, a font close to the San Francisco font on macOS.

## 0.2.19 - 2026-10-16

### Changed
- New lock screen: "Welcome back!", a password field with a show and hide eye, an Unlock button and Unlock with Windows Hello. The app name sits in the title bar.
- The interface uses the system font: San Francisco on macOS, Segoe UI Variable on Windows 11.

### Fixed
- The switches on AI access no longer animate when you open the screen.

## 0.2.18 - 2026-10-16

### Changed
- The lock screen uses the same grey as the rest of the app.
- Locking no longer shows a lock icon in the middle: the lock screen simply fades in.

### Fixed
- Updating always installs the newest version, even when a newer one came out after the app found the first.
- The sidebar highlight appears on the section you click when nothing was selected before, instead of sliding in from the last one.

## 0.2.17 - 2026-10-16

### Changed
- New lock screen: just one password field on a dark background, with Windows Hello and Unlock inside the field. No card, no extra text.
- Windows Hello uses the passkey symbol instead of the face.

## 0.2.16 - 2026-10-16

### Changed
- Menus work the same everywhere: right click a host, snippet, port forward, key, password, known host or log entry for its actions, or use its "…" button. Both show the same actions, in the same order, with Delete last in red.
- Port forwarding moved Delete into the "…" menu. The identity, password and known host tables use a "…" per row instead of separate edit and delete buttons.
- Terminal tabs, terminal panes and SFTP use the same menu, so they look and behave like the rest of the app.

### Fixed
- Menus no longer fly in from the top left, which happened with a changed animation speed or while the details pane slid in.
- A changed animation speed no longer animates layout changes that should be instant.
- A second click on a terminal pane's "…" closes its menu instead of opening it again.

## 0.2.15 - 2026-10-12

### Fixed
- The AI gets a clear "vault is locked" answer instead of an empty host or snippet list.
- Denied AI requests that were grouped to keep the log short are now always counted in the audit log.
- Hosts with a wildcard entry in known hosts no longer raise a false "host key changed" alarm.
- Port forwards come back after a short network drop instead of staying off.
- Cancelling a folder download stops right away, even while the size is still being counted.
- Files with very long names can be transferred.
- A wrong password for an export file says so instead of blaming the master password.
- The import message counts identities too.
- On Windows the data folder is locked to the signed in account even when a local account has the same name.
- Settings and the update popup use the same update logic, with the same progress and error texts.
- Ctrl+Shift+P reaches the terminal again.
- Right clicking a host while the editor is open no longer opens a stray menu later.

### Removed
- More unused code and an old icon file.

## 0.2.14 - 2026-10-12

### Security
- Saving a host from Port forwarding or the Keychain no longer clears its AI mark. Only Confirm host does, and only if the host still matches what you saw in the dialog.
- The AI can no longer run commands or transfer files on a host, or through a jump host, that it changed until you confirm it.
- Importing an export could give a host another host's password when two saved passwords had ids like `x` and `x-2`.
- A protected path written as `~/...` now also trips the kill switch when it appears in a command.
- Locking a host closes the AI's open connection to it right away.

### Fixed
- When the AI edits a host without naming a sign-in, the sign-in is kept, so tags or a new name no longer reset the host. When it does change the target, running port forwards are stopped.
- When the AI edits a snippet without naming hosts, the snippet keeps its hosts.
- AI commands that wait for input end right away instead of hanging for five minutes.
- AI transfers ask for an absolute local path instead of writing next to the app.
- A failed sign-in at a jump host shows that error instead of asking for the target host's password.
- Snippets use agent forwarding when the host has it on.
- New files from SFTP keep the permissions of the source on macOS, so a private file stays private.
- Folder transfers include symlinked files, and on Windows skip names that cannot be stored instead of failing.
- Snippet output keeps the last 20 runs, and the SFTP list no longer redraws an unchanged folder every few seconds.

### Removed
- Unused internal commands and unused packages.

## 0.2.13 - 2026-10-10

### Fixed
- The update popup keeps its size while downloading: the release notes stay, and the progress bar sits next to the Updating button.

## 0.2.11 - 2026-10-10

### Changed
- Protected paths start with just .ssh/authorized_keys and .ssh/config again. The authorized_keys entry also covers authorized_keys2 and the Windows administrators_authorized_keys file behind the scenes, and lists that got those two entries automatically are cleaned up once.

## 0.2.10 - 2026-10-10

### Changed
- A host the AI created or changed has a Confirm host button that shows its address and sign-in and removes the AI mark.

### Fixed
- The reconnect countdown in the status bar no longer shows a double space.

## 0.2.9 - 2026-10-10

### Changed
- Buttons on the right of a screen header line up with the window chrome: the close button on Windows, the lock on macOS.

## 0.2.8 - 2026-10-10

### Changed
- The update dialog shows what is new in the version, taken from this changelog, and stays compact when there is nothing to show.

## 0.2.7 - 2026-10-10

### Security
- A host the AI created or redirected is marked and asks for confirmation (address and sign-in shown) before you connect; until then every connection to it, also over a jump host, is refused.
- The AI can no longer bind a secret of the wrong kind to a host; a private key is never sent as a password.
- The data folder guard can no longer be bypassed with UNC or device paths, and AI tools stop at once while the vault is locked.
- Protected paths also catch Windows forms like a trailing dot, alternate streams and 8.3 short names.
- A retried AI command checks the policy again first, and a jump host change locks its dependents in the same step.
- Repeated denied AI calls no longer flood the audit log.
- Imported snippets need a review before they run and only target imported hosts; an import cannot add a second key for a known host.
- Snippets keep their AI review mark until you review or edit them; the review dialog shows the targets, focuses Cancel and arms after a moment.
- Pasting with Shift+Insert or the macOS Edit menu is filtered too; terminal links open only with Ctrl or Cmd and only for http(s).
- Hidden characters are marked in approvals, logs and SFTP file names; long commands must be scrolled to the end before Approve.
- Approval and host key dialogs re-arm when the window loses focus.
- Release builds no longer see the signing key; signatures are verified before a release goes live.

### Fixed
- A failed master password change can no longer leave the vault encrypted with the new password.
- Unreadable host or snippet data is never overwritten by the next save.
- Stop also works while a snippet run is still connecting, and locking stops running snippet runs.
- Closing a terminal no longer hangs after a huge paste.
- Interrupted SFTP uploads, copies, downloads and editor saves never destroy the original file.
- Port forwards survive fast start, stop and start, and one slow client no longer stalls the others.
- The connection test no longer stores the typed password, and exporting no longer clobbers a file next to the target.
- Locking asks about an unsaved host and saves pending snippet edits; Close other tabs asks once for all unsaved tabs.
- Forwards autostart after a retried load, the update progress survives leaving Settings, and a few drag and timer leaks are gone.

## 0.2.6 - 2026-10-08

### Fixed
- macOS: the traffic lights are now exactly on the title bar centre line (0.2.4 put them a point too low).

## 0.2.4 - 2026-10-08

### Fixed
- macOS: the traffic lights sit on the same centre line as the rest of the title bar.

## 0.2.3 - 2026-10-08

### Fixed
- The Windows taskbar shows the current app icon. Kestral now sets the large window icon itself, so Windows no longer falls back to an old cached one.
- Check for updates shows Checking for at least half a second instead of flickering.

## 0.2.2 - 2026-10-08

### Changed
- Stop really stops a snippet run: running commands end and waiting hosts are skipped. Clear only clears the output of a finished run.
- Snippets: Duplicate in the more menu, a shorter Paste to terminal button, and no second run button in the list.
- The new tab palette offers SFTP for every host (Shift+Enter).
- Everything in the title bar shares one centre line, and the tab close and new tab buttons use the very same cross.
- Dragging a host onto the tab strip no longer opens a tab; use the palette or Move to new tab instead.
- Releases build Windows and macOS in parallel with a shared cache.

## 0.2.1 - 2026-10-08

### Security
- Imported known hosts can no longer contain wildcard patterns, and an exact host key always wins over a wildcard entry, so one line cannot vouch for every server.
- Replacing a changed host key no longer removes wildcard lines that cover other hosts.
- Host names and user names are checked: no spaces, commas, wildcards or shell characters.
- When the AI changes the address or sign-in of a jump host, AI access is locked for every host that connects through it too.
- Importing a vault export never carries over AI permissions, agent forwarding or autostarting forwards, never binds an imported host to one of your own credentials or identities, and drops jump hosts that were not part of the import.
- The approval dialog shows every line of a command with line numbers, marks hidden characters, shows user@host:port, names uploads and downloads, and keeps Approve disabled for a moment after each new request.
- Snippets the AI created or changed are marked and show a full preview before they run or get pasted.
- Pasting into the terminal strips escape and control characters.
- Exported private keys are created readable only by you, even when they replace an existing file.

### Fixed
- A server can no longer flood memory while Kestral detects its shell.

## 0.2.0 - 2026-10-08

### Changed
- New look: the sidebar on the left, Chrome style tabs on top and the content below, split by two full length lines. Tabs can be dragged to reorder, the terminal starts right under the tabs, and address, state and latency live in the status bar.
- SFTP opens as its own tab, and Settings sits at the bottom of the sidebar.
- Hosts, snippets, port forwarding and keys show a calm read only view first. Edit switches the same pane into a form, no more popups.
- The start mode of a port forward (manually, when Kestral opens, when the host connects) can be changed right in the rule view.
- Calmer lock screen with the original dot background. Windows Hello can prompt automatically.
- AI commands reuse one SSH connection per host instead of reconnecting every time.
- Faster unlock and faster log loading.
- New app icon.

### Security
- If the AI changes how a host signs in, AI access to that host is locked again, just like a change of address.
- authorized_keys2 and the Windows administrators_authorized_keys file are protected paths too. Existing lists get them once.
- SFTP refuses remote file names that would escape the target folder.
- Release builds pin every workflow action to a fixed commit.

### Fixed
- A timed out AI command is stopped on the server instead of running on.
- Audit entries recorded while the vault is locked are kept and written after the next unlock, and the log can no longer be emptied by accident.
- Locking cancels running SFTP transfers.
- Port forwards whose connection dropped no longer show as running.
- SFTP tabs no longer freeze and ignore clicks.
- Several leaks and stale states in SFTP, logs, the host editor and tab dragging.

## 0.1.55 - 2026-09-02

### Changed
- AI file transfers can use any local path. Protected paths still stop AI access when a transfer touches one, locally or on the server.

## 0.1.54 - 2026-08-30

### Fixed
- Collapsing a script log no longer crashes the view.

## 0.1.53 - 2026-08-30

### Changed
- Back to the original neutral palette.

## 0.1.52 - 2026-08-25

### Changed
- Lighter, neutral background for the main window and the login screen.

## 0.1.51 - 2026-08-25

### Changed
- A near-neutral palette replaces the blue tint.

## 0.1.50 - 2026-08-25

### Changed
- Cooler palette and a calmer animation-speed control.

## 0.1.49 - 2026-08-22

### Added
- Vault export and import as an encrypted file with its own password. Import merges into the current vault.

### Changed
- The Claude Code skill is the single way for an AI to use Kestral.

## 0.1.48 - 2026-08-22

### Fixed
- The macOS build is ad-hoc signed, so it opens with right-click Open.

## 0.1.47 - 2026-08-21

### Added
- A macOS (Apple Silicon) build alongside Windows.

## 0.1.46 - 2026-08-19

### Changed
- The loading window matches the system light or dark theme.

## 0.1.45 - 2026-08-19

### Fixed
- The tray shows the new AI access state as soon as it is toggled.

## 0.1.44 - 2026-08-19

### Changed
- Shorter tray menu labels, with the AI status line on top.

## 0.1.43 - 2026-08-19

### Added
- The tray menu shows whether AI access is on.

## 0.1.42 - 2026-08-19

### Changed
- AI file operations follow the host's file policy. Free no longer asks for approval.

## 0.1.41 - 2026-08-19

### Added
- Closing the window can keep Kestral running in the tray, so tunnels and AI access stay up. You choose once, and can change it in Settings.

## 0.1.40 - 2026-08-19

### Fixed
- No more crash when a terminal reconnects or a terminal tab closes.

## 0.1.39 - 2026-08-14

### Fixed
- The terminal is sharp again. A dependency change had removed the WebGL renderer and moved xterm to a version without a stable one, so the terminal had fallen back to the blurry software renderer. Pinned back to the known-good xterm + WebGL stack, in both the interactive terminal and the script output.

## 0.1.38 - 2026-08-12

### Changed
- If an in-app update ever fails to download, the update dialog and the Settings panel now offer "Get it from GitHub", which opens the release page in your browser, plus "Try again", so you are never stuck. The error message and dialog layout are tidied up.

## 0.1.37 - 2026-08-12

### Fixed
- The "Update ready" dot in the sidebar no longer blinks far too fast when the animation-speed setting is turned up; it is now excluded from that scaling like the terminal cursor.

## 0.1.36 - 2026-08-12

### Changed
- The updater now retries a failed download a few times with a short backoff. GitHub's release CDN and some antivirus scanners drop the connection intermittently ("error sending request"), and a retry usually gets through.

## 0.1.35 - 2026-08-12

### Changed
- Update errors are now shown as short, friendly messages instead of the raw request error and URL. A failed download can be retried in place with a "Try again" button, and common causes (no connection, blocked by antivirus, not published yet) are named.

## 0.1.34 - 2026-08-12

### Changed
- Streamed script runs are bounded like one-shot commands now: a run times out after 30 minutes and the kept output is capped, so a stray runaway command such as `yes` cannot stream forever or exhaust memory.

## 0.1.33 - 2026-08-12

Security hardening pass from a full whole-app audit.

### Security
- Host-key verification: a known host that presents a key of a different algorithm is now refused as a suspected man-in-the-middle / downgrade, instead of being silently trusted on first use.
- AI SFTP uploads from outside the AI transfer directory now require explicit approval that shows the real local path, even on Free hosts, so the AI cannot silently read an arbitrary local file (such as a private key) and send it out.
- The command kill switch normalises paths like the SFTP guard, so `.ssh//authorized_keys` or `.ssh/./authorized_keys` variants can no longer slip a protected path past it, and listing a protected directory is now blocked too.
- What the AI may list is now saved to disk, so narrowing it is no longer silently reverted to the permissive defaults on restart.
- Command output (16 MB) and SFTP downloads (2 GiB) are capped and commands time out after 5 minutes, so a runaway or hostile command cannot exhaust memory and crash the app.
- Batch downloads use only the server file's base name, so a hostile server filename cannot write outside the chosen folder.
- Command auditing in the terminal suppresses a much broader set of secret prompts (tokens, OTP/2FA, keys, PINs), erring toward not logging.
- On Windows the data directory (vault, audit log, MCP token) is locked to the current user.
- The audit log's disk writes are serialised so an entry cannot be lost during compaction.

## 0.1.32 - 2026-08-12

### Fixed
- Running `clear` (or Ctrl+L) now drops the scrollback too, so you can no longer scroll back to the output from before the clear. Full-screen apps like vim or less are left alone.
- The terminal no longer occasionally drops characters or garbles the prompt. It uses the reliable renderer again and no longer resizes the remote terminal to a tiny size while its tab is hidden.
- When a session disconnects, the overlay now sits above the terminal, so the Reconnect button is clickable and the terminal can no longer be scrolled behind it.

## 0.1.31 - 2026-08-11

### Changed
- Script output is a live terminal now: it streams as the command runs, not only when it finishes, and looks exactly like a normal session (same font, colours and GPU rendering). Each host's log expands on click with a chevron instead of on hover.
- The AI can upload from any local file, not only from the AI transfer directory. Downloads still land in that directory, and uploads remain gated by the per-host file policy and audited.

## 0.1.30 - 2026-08-09

Hardening pass from a full code review.

### Fixed
- Security: the protected-paths guard now canonicalises paths the way the SSH server does, so variants like `.ssh//authorized_keys` or `.ssh/./authorized_keys` no longer slip past it. Protected paths are off-limits to the AI for reads (SFTP download) as well as writes. Repointing a host to a new address now also clears its agent-forwarding config, so the AI cannot redirect the vault keys to another server.
- AI access time limits are stored as an absolute expiry, so restarting the app no longer resets the countdown or silently re-enables access after the window has elapsed.
- Port forwards free their local port and stop tracking when their SSH session dies (a host reboot), and are stopped when their host is deleted, instead of leaking.
- Autostart forwards start once per unlocked session, not every time you revisit the Hosts view, so a tunnel you stopped by hand stays stopped.
- The host grid no longer renders empty gutter columns when you have only a few hosts.
- Keyboard access: hover-only controls now also reveal on focus, and the "AI access stopped" dialog is a proper alert dialog with focus, Escape and a screen-reader role.
- The on-disk audit log is trimmed during long sessions, not only at startup. RSA keys are refused by the vault agent, which cannot sign them correctly, instead of failing silently.

## 0.1.29 - 2026-08-09

### Fixed
- The AI duration selector laid out its options so a wider label like "No limit" overflowed its slot, which meant clicking it could land on the neighbouring option (so "No limit" ended up as 4h) and the highlight looked off. Options now size to their labels, so the click, the selection and the highlight all match, and "No limit" really turns off the time limit.

## 0.1.28 - 2026-08-09

### Changed
- Host cards now flow in independent columns. Expanding a card's tunnels on hover pushes down only the cards below it in the same column, not the whole row, so the neighbours no longer show gaps.
- Script output stays put when you switch to another section and come back.
- In script output, each host's log opens on hover so a run across many hosts stays compact, and the log now looks like the normal terminal.

## 0.1.27 - 2026-08-08

### Fixed
- Hovering a host card that has port forwards no longer stretches its grid row, so the other cards in that row no longer show empty gaps. The tunnel controls float in as an overlay attached below the card instead.

## 0.1.26 - 2026-08-08

### Fixed
- The segmented selectors (like the AI duration) now line up their highlight with the selected option even when options have different widths, so "No limit" no longer leaves the highlight hanging over its neighbour.

## 0.1.25 - 2026-08-08

### Changed
- The whole port-forward row on a host card now slides in only when you hover the card, so cards stay clean at rest.

## 0.1.24 - 2026-08-08

### Added
- AI access can stay on with no automatic time limit. Pick "No limit" as the duration and it stays on until you turn it off.

### Changed
- The keychain shows keys and passwords in separate, clearly labelled sections.
- The script editor is a proper multi-line field instead of a single line.
- Run several scripts at once: each run gets its own output panel and they run side by side.
- Crisper terminal text via GPU rendering where available, with proper line spacing so the bottom row is no longer clipped. Command output uses the same spacing.
- Port-forward start and stop buttons on a host card now appear on hover, keeping the card tidy.

### Fixed
- Reconnecting a terminal after a drop or a reboot is cleaner, with a clear "Connection lost" notice and a refit once it is back.

## 0.1.23 - 2026-08-04

### Added
- Protected paths: files the AI may never change, with `~/.ssh/authorized_keys` and the SSH client config protected by default. If the AI tries to write one over SFTP, or runs a command that names one, AI access is switched off immediately and you have to turn it back on yourself, so it cannot look for another way in. The list is editable in Settings under the AI section, matched by trailing path so a single entry covers every home directory.

## 0.1.22 - 2026-08-04

### Fixed
- No white flash on startup anymore. The window paints the dark theme background before the app finishes loading.

### Changed
- Faster startup: the terminal engine loads on demand when a session or command output is first shown, rather than at launch. That cuts the initial load by about a third.

## 0.1.21 - 2026-07-29

### Fixed
- Starting or stopping a port forward no longer changes the host card's size. The open-in-browser button keeps its space when the tunnel is off, and the start/stop button has a fixed width.

## 0.1.20 - 2026-07-29

### Changed
- Clearer error when a port forward's local bind address does not belong to this machine. Instead of a raw OS error, it explains that the left side is where Kestral listens here (use 127.0.0.1 or 0.0.0.0) and the remote target belongs on the right side.

## 0.1.19 - 2026-07-28

### Changed
- Faster release builds (build configuration only), no change in behaviour: the desktop build no longer produces the unused mobile library outputs, and CI caches npm.

## 0.1.18 - 2026-07-28

### Changed
- Internal code cleanup, no change in behaviour.

## 0.1.17 - 2026-07-28

### Fixed
- A port forward bound to "localhost" no longer shows the "reachable from your network" warning. localhost and ::1 count as loopback, just like 127.0.0.1, so the tunnel stays on this machine.

## 0.1.16 - 2026-07-28

### Added
- Port forwards can bind to a chosen local address, not just loopback. Leave it at 127.0.0.1 to keep a tunnel on this machine, or set 0.0.0.0 or a LAN address so other devices on your network can reach it, for example to tunnel a remote service and open it from your phone. A warning shows when a forward is exposed beyond this machine.

## 0.1.15 - 2026-07-28

### Fixed
- Starting a port forward no longer trips over "address already in use" when autostart and a manual start race, or when a tunnel is stopped and immediately started again. Stopping now waits until the local port is actually released, starting reserves the slot so it cannot run twice, and if another program really holds the port the message says so plainly.

## 0.1.14 - 2026-07-28

### Fixed
- Host cards no longer stretch to match the tallest card in their row, so a card with port forwards no longer leaves empty space at the bottom of its neighbours.

## 0.1.13 - 2026-07-28

### Added
- Local port forwarding per host, like `ssh -L`. Configure forwards on a host (local port to a remote host and port, usually localhost) and start or stop each one from the host card, with a live status dot and a one-click open in the browser. Reach a service that only listens locally on the remote, for example a web UI on 127.0.0.1. Listens on the loopback interface only, and optional autostart brings a tunnel up after unlock.

### Changed
- Agent forwarding now signs from the vault instead of your operating system's SSH agent. Pick which vault keys a host may use; Kestral answers the remote's sign requests itself, so the private key never reaches the host, and every signature is written to the audit log. The AI can never turn this on, but a session on a host where you enabled it can use the forwarded keys.

## 0.1.12 - 2026-07-28

### Fixed
- SSH connections stay alive during idle periods. Keepalives run every 15 seconds and short interruptions are tolerated, so a session no longer drops just because the window was in the background for a while.
- The terminal cursor blinks at a normal rate again instead of racing when the animation-speed setting is changed.

## 0.1.11 - 2026-07-28

### Added
- Per-host SSH agent forwarding (ForwardAgent). Off by default. When enabled, commands on that host can authenticate with the keys in your local SSH agent, for example git push to another server, without putting a private key on the host. Only enable it for hosts you trust.

## 0.1.10 - 2026-07-25

### Changed
- App icon is just the feather now, with no background.

## 0.1.9 - 2026-07-25

### Fixed
- AI access remembers its on or off state on disk and restores it after a restart or update. Only turning it off yourself keeps it off.

## 0.1.8 - 2026-07-25

### Changed
- Lighter blue app icon background.
- The window title bar shows the feather alone, without the badge.

## 0.1.7 - 2026-07-25

### Added
- Settings shows the current version and a polished in-app changelog.

## 0.1.6 - 2026-07-25

### Fixed
- Release builds now publish reliably, so self-update always finds the latest version.

## 0.1.5 - 2026-07-24

### Changed
- AI access turns on immediately after an update when "on by default" is set, with no lag.
- Calmer check-for-updates animation with the status on the right.

## 0.1.4 - 2026-07-24

### Changed
- New app icon: a white feather on a bluish-black badge.

## 0.1.3 - 2026-07-24

### Added
- Update dialog on launch offering "Update now" or "Later".
- Sidebar button that appears when an update is available.

## 0.1.2 - 2026-07-24

### Added
- Application icon.

## 0.1.1 - 2026-07-24

### Added
- Self-update through GitHub releases with signed installers.
- Updates panel in Settings.

## 0.1.0 - 2026-07-24

### Added
- SSH client with a real terminal and multiple sessions per host.
- SFTP file browser and transfers.
- Encrypted vault for keys and passwords (Argon2id, XChaCha20-Poly1305) with a change-master-password option.
- Built-in MCP server for controlled AI access: off by default, per-host policy (locked, confirm, free), approval dialogs and a full audit log.
- Runnable scripts across hosts with an embedded terminal.
- Ed25519 key generation and credential reveal in the keychain.

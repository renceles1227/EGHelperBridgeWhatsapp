STANDARD OPERATING PROCEDURE (SOP)
EG Helper -> WhatsApp Supervisor Group Automation
================================================

Target EG Helper Extension ID: lmmgjbnabmkgccdmlgjkkobbpbojhndc
Target WhatsApp Group / Chat: EG Supervisors
Auto-Click "Copy and mark sent": Enabled
Auto-Send in WhatsApp Web: Enabled

PART 1: ONE-TIME INSTALLATION (5 MINUTES)
-----------------------------------------
1. Download & Extract Extension
   - Click "Download Chrome Extension (.zip)" in the web dashboard.
   - Unzip the folder to a permanent location on your PC (do not delete it after loading).

2. Load the New WhatsApp Extension in Chrome
   - Open chrome://extensions in Chrome.
   - Turn ON "Developer mode" (top-right toggle).
   - Click "Load unpacked" and select the unzipped folder.
   - Copy the new Extension ID shown on the card (or click the extension icon -> Copy ID).

3. Configure Target WhatsApp Group
   - Click the new extension's icon in the Chrome toolbar.
   - Enter the EXACT WhatsApp Group Name: "EG Supervisors"
   - Ensure "Bridge active", "Auto-click Send in WhatsApp", and "Auto-send when Copy and mark sent copies" are checked.
   - Click "Save Settings".

4. Connect Your Privately Made EG Helper Extension (Recommended Permanent Setup)
   - Paste your new Extension ID (<PASTE_YOUR_NEW_EXTENSION_ID>) into Step 2 of Automation Setup and download "eg-helper-watcher.js".
   - Open your private EG Helper extension folder on your computer.
   - Copy "eg-helper-watcher.js" into that EG Helper folder.
   - Open EG Helper's "decide.html" in a text editor and add this one line right before </body>:
     <script src="eg-helper-watcher.js"></script>
   - Go to chrome://extensions and click the Reload icon on EG Helper.
   (Alternative if you cannot edit EG Helper's folder: skip editing decide.html; either run the script in Chrome DevTools -> Sources -> Snippets with Ctrl+Enter at shift start, OR click the green "Copy and mark sent" button manually and let Clipboard Auto-Send forward it.)

PART 2: DAILY SHIFT START CHECKLIST
-----------------------------------
1. Open https://web.whatsapp.com in Chrome and verify your WhatsApp account is signed in (keep this tab open during your shift).
2. Open EG Helper (decide.html) and verify "Shift started" and "Leave over-$60 orders to the supervisors" are active.
3. Confirm the bottom-right status bar on EG Helper reads "Connected to WhatsApp Extension".

PART 3: LIVE WORKFLOW & VERIFICATION
------------------------------------
1. When an over-$60 load moves into "Send to supervisors now (N)", the watcher captures Name, Amount, and Order #.
2. The new extension searches "EG Supervisors" on WhatsApp Web, pastes the formatted message, and clicks Send.
3. Once WhatsApp confirms delivery, EG Helper automatically clicks the green "Copy and mark sent" button so the order clears.
4. Deduplication prevents the same Order # from ever being sent twice if EG Helper refreshes.

PART 4: TROUBLESHOOTING
-----------------------
- "Chat not found in WhatsApp sidebar": Make sure the group name in the extension popup matches the WhatsApp group title character-for-character.
- Messages not sending: Check that web.whatsapp.com is logged in and not showing "Phone not connected" or a QR code.
- Need to pause temporarily: Click "Pause" on EG Helper's bottom-right bar or uncheck "Bridge active" in the extension popup.

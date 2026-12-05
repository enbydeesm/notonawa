# What's new

The app's release notes, newest first: the "What's new" dialog shows them.
Write new notes under a `## Next` heading at the top: `npm run deploy:prod`
renames it to the version it deploys (the date and time, UTC:
`YYYY.MM.DD.HHMM`), and until then they're not in the app. Older releases
end in 001, 002… for each release that day instead. Notes are `- `
bullets, in plain words for the people using the app. Lines under a heading
before its first bullet are an intro (a blank line between paragraphs), and
a `- ` indented under a bullet is a sub-bullet of it. Every deploy gets a
new version, notes or not. After editing, run `node scripts/releases.mjs`.

## Next
Harnesses in the poser
- The Rope tab has harnesses: tap Upper to put a Boxtie, Tengu, Tenshi, Strappado or Butterfly on the figure in one go. Its arms are set to the position the harness is tied in, and Undo takes it all off.
- An upline on an arm tied in by a harness (like a strappado's) now raises and lowers the whole body when you change its Length, instead of freezing and snapping back.
- Tap Lower for a futomomo on either leg (it folds just that knee), a hip harness, or a booty basket sitting or standing (it puts the body in that position).
- Save ropes you've laid as your own harness from the same picker (Save new preset), to put on any pose later.
- Tap a harness's rope and change its color: it asks whether to color the whole harness or just that rope. Ropes are named now, like "Boxtie · rope 2" or "Rope 3 – Chest".
- The rope's color and thickness are one button each, opening the choices. + Hardpoint is at the end of the hint.
- Every position and harness picker shows a picture of each one, and has My positions (or My harnesses) to show only yours. Save as preset is now Save new preset.
- On the Pose tab, Facing comes first, then Arms and Body.
- Dragging an arm in a harness no longer freezes the poser: locked ropes are much quicker to move against.
- A rope can have up to 300 points, and laying one past that carries on in a new rope tied on at its end.
- The harnesses lie on the skin, only stepping up where the rope crosses itself, with far fewer points to move, and follow their step by step instructions more closely.
- Choosing an upper body harness with another already on asks whether to remove the one there or add the new one on top.
- The thickness choices show each thickness again. With the eraser on, tapping the color or thickness turns it off; tap again for the choices.
- A chosen rope's points are now small dark dots, the one you've chosen white, so you can see the rope round them. ‹ and › choose the point before or after along the rope (handy in a busy friction), and the new +‹ and +› add one.
- While laying a rope, the point row changes the layer of the point you just placed, so you can tie frictions over and under as you go.
- Send backward now goes below 0, to −1 and −2, pressing a point into the body: frictions sit snug under the rope they hold, instead of stacked far out.
- Rope between its points lies on the skin, without bowing away from it or kinking at each point, and smooths out when you take a point out.
- Choose how long your journal stays unlocked without use: 10 minutes, 1 hour, 8 hours or 1 day, in Settings (Stay unlocked for). It's 1 hour unless you change it, the same on all your devices, and you'll be asked once after you next unlock.
- If the journal locks while you're partway through a tie, plan, workshop, person, location or pose, it opens again as you left it when you unlock. Photos and videos added to something not yet saved need adding again.
- Removing a point from a rope no longer removes the ropes and cinches tied onto it: they stay where they were.
- Move where an added rope or cinch is tied on by dragging its dot along the rope. Cinch and Add rope now start from the chosen point, or from the × if no point is chosen.
- Lay two ropes at once: the rope thickness choices have a second row of double lines. Each tap puts a point on both ropes, side by side a rope's width apart.
- Saving a harness now lets you choose which parts of the body keep their position. By default it's the parts with rope on them (a futomomo keeps just its hip and knee), shown in one line; quick buttons pick the arms, the body, everything or nothing, and Customize lets you tick parts one by one.
- Tick "Keep whole body orientation" to save the body's height, tip and turn too (it's ticked for you with Body or All). The picture shows the kept parts in yellow, zoomed in on the figure from the side you were looking at.
- Each rope's lock is saved with the harness, as it was on the figure, and you can tap it on or off as you save. Uplines aren't listed, as they can't be part of a harness.
- The save harness screen is tidier: Upper and Lower sit beside "List it under", and the rows are more compact.
- The shoulder sliders are now Raise (how high the arm is lifted), Direction (which way: front, out to the side, or behind) and Twist out. Out to the side stays out to the side however high the arm goes, so arms overhead and behind the back are much easier to set. With the arm overhead, Direction tips it without spinning it round. Your saved poses, arm positions and harnesses open exactly as they were.
- As the arm rises, the collarbone and shoulder blade now move with it, as a body's do.
- The skin where the arms and legs meet the body no longer bulges out under a raised arm or folds into a pit at the front of the hip when the legs are crossed, and blends smoothly into the body instead of stopping at an edge.
- Harnesses that set a body position (the booty baskets) now sit the figure on the floor, rather than lifting it to keep its hands where they were.

## 2026.11.29.0908
People, Location, and icon updates
- The navigation bar has all new hand-drawn icons. Also the [+] button in the nav is gone: add a tie from the "Add a Tie" card at the top of Ties. If you hate it, let me know using the feedback button or via the discord. Also an updated logo on Sign in, Unlock, the menu and the welcome tour.
- Photo albums, event links, and social aliases now have hyperlinks next to labels in saved forms.
- Scene Name has moved next to Name, Socials is renamed to "Aliases & Links" and has new values for Discord and Website, and dropdown and cards now display icons for social platforms.
- Locations have a Nickname and Aliases & Links too, with Shibari Study and Shibari Atlas, and a Street field for address. Their cards show an icon when there are notes instead of the notes themselves.
- New settings: whether scene names show before, after or in place of people's names, and whether cards show a location's name or nickname.
- Choose default people: you, and one other person, are added to new ties and workshops with their usual role. Untick Default on yourself to stop being added.
- "Based in" on People forms is now City, State and Country, and what you'd saved before has been split into them where possible.
- Linked people have a Linked dialog: whether you've shared your profile with them, their Safety Number, and Unlink button.
- Workshop cards show the cost under the date, a cap by who taught it and a rope hank by who you tied with; Album, Event and Maps links have a link icon.
- In light mode, links, icons and outlines are now purple. The poser's sliders are purple in both modes.

## 2026.11.27.0312
- Join the nōtonawa Discord from the menu, under Tutorial.
- Rope now locks tied body parts! By default rope that spans two body parts or body to hardpoint start 'locked' to their drawn length. Select a rope and tap the lock icon to unlock rope and allow it to stretch when the body moves. Position presets will ignore the lock and stretch rope automatically.
- Rope can be layered to model frictions more accurately. After selecting a rope, tap a point to change it's layer, 0-4. Tap the arrows to add a new point.
- Rope now follows the skin as the body bends, and crosses straight between parts, as in a futomomo.
- New body and arms presets: strappado, sitting with legs open, closed or crossed, chair pose, and more.
- People on ties and workshops stay in the order you entered them, with you last on cards.


## 2026.11.19.1829
- Turn on notifications to hear when a connection sends you something, and for announcements from us. Choose which ones, for each device, in Settings.
- Install app is in the menu now, so you can still install nōtonawa after dismissing the banner. You should reinstall the app to show the new improved logo! 
- Sign in on a new phone or computer without your recovery code: choose "Sign in with another device" there, scan the code it shows with a device you're signed in on, pick the number it shows, and confirm with your passkey. Then add a passkey on the new device.
- The logo and app icons have been updated.

## 2026.11.16.0758
Now with more encryption flavor!
- EVERYTHING in your journal is now encrypted on your device: ties, plans, workshops, people, locations, tags, drawings and poses--not just notes and photos. The privacy policy has been updated to reflect this.
- Connected accounts now talk privately: our server keeps no record of who is connected to whom.
- Send a tie, plan or workshop straight to a connection, and share your profile back when you accept an invite.
- Cinch any rope, not just uplines: tap a rope, then Cinch, and tie it to another rope or the body. With Move the body ticked, shortening it brings those parts of the body together.
- Raise and lower uplines: tap an upline and its Length lifts or lowers what it's tied to. The body will swing, tip and turn until its weight sits as low as its taut uplines allow. You can still freely pose or draw uplines. Tap Dangle in the Rope tab when you want it to settle. Limbs stay as posed, and a body touching the floor is left alone. It's not a physics engine, just a constraint solver.
- Rope now lies on the body better, rather than clipping through. Turn on Wrap at the top of the 3D view, set how many turns with + and −, and tap an arm, a leg or the body to lay turns of rope round it there.
- The Hips sliders now pivot just the pelvis.
- The poser's ring is 50% bigger.
- A new welcome tour walks you through the app. Replay it any time from Menu > Tutorial.

## 2026.11.09.0624
Workshop updates and visual viewer improvements
- Workshops moved to 3rd position and the top navigation bar is now pinned at the top
- Workshops have a new role, "audit"
- Link ties and plans to a workshop: + under a workshop's new "Ties and plans" links one you have, or starts a new one already linked. A tie's or plan's own entry shows its workshop too.
- Workshop form updates: Attendees is now Size, Location and 1 educator is open from the start, new rating fields (difficulty, value, etc), track what a workshop cost, and total your spend in the summary and analytics views. On a workshop you teach, the cost is what you earned.
- Analytics has a Workshops card, a cap under each month you went to one (tap it to list them), Practiced most (your workshops by the ties on plans you learned there), and workshops on the map as teal diamonds.
- Updates to visual's details: a much bigger caption box that grows as you write (up to 1,000 characters), a ✓ to save it, and all its buttons as icons on one row. Photos and videos can be copied to another tie, plan or workshop too.
- New option in the menu, Tutorial: brings the welcome message back up. (Coming soon: a click through tutorial of app features)
- Various updates to cards in the list view and some fixes: picking a person no longer clears the role you'd already chosen when they have no default role. Photos now start at full width when swiping through visuals.

## 2026.11.05.0231
Model Poser UI Overhaul!!
- New layout: Pose, Rope and Scene are tabs across the top. Undo, redo and the pencil sit on the view's top left, and a cube on its top right picks the view (front, sides, back or above). Download and Add to visuals moved to the foot, beside Save pose, as icons.
- Scene holds what you set up once-ish: the hardpoint (tap the one there to take it away, again to put it back) and the body's shape, with Save as my model, Load default and Reset (back to your model).
- Positions (Body, Arms) and Facing (Turn) each have their own spot in Pose.
- Tap a rope and its own panel shows: Cinch, Slide (along the bamboo) and Add rope, and one box for its slack, its position or a cinch's length. Cancel and Finish only show while you're laying a rope.
- On the Rope tab, the hardpoint sits at the end of the top row: its icon and name (tap it to change it in Scene), or + Hardpoint when there's none.
- In Pose, tapping off the body lets go of the part you were posing.
- A new jute color in place of grey, for ropes, the pencil and drawings (anything you made grey stays grey). Rope now defaults to jute color.

## 2026.11.01.2141
- Ropes in the poser: tie more than one cinch on an upline, cinch an upline to itself, and tap back and forth to make a cinch through several points before Finish rope.
- Add rope starts a new rope from the spot you tapped on another rope. A black dot shows the spot.
- Give an upline slack to make it sag. Cancel rope drops the rope you're laying.
- The hardpoint's sliders are folded under Hardpoint Settings.
- Barbie Foot! Tap the toes to bend them up or down at the ball of the foot.
- The back bends further back, and the hips can tilt, hike and turn, keeping the legs where they were.
- "Allow collisions", bottom right of the poser's view, is on to begin with: body parts can move into each other, turning orange while they do. Turn it off to keep parts apart (they turn red, and settle when you let go), and choose to fix any collisions left or leave them until you move those parts again. Either way, joints only bend as far as a body can.
- Drag the head up or down to lift or lower the whole body, as the Height slider does. A hint at the bottom left of the view says so.
- The feet follow gravity: as the body lifts or a leg bends, a foot rises onto its ball with the toes still on the floor, then points en pointe once it leaves the floor. Back down, it lands flat. Its ankle and toes are yours to set while it's in the air.
- The poser has its own button in the top bar, after Education. Opened from there, Save pose and Add to visuals ask which tie, plan or workshop to put it on: search all three at once, or tap the one you used last, at the top of the list. Or make a new one: its form opens with the pose already in it, ready to save.
- Bug and feedback sends again: since the app's new version numbers, it was refusing to.

## 2026.10.31.0124
A new rope icon and lots more model poser updates!
- The figure is now a realistic body that bends at the joints like a human person theoretically does.
- Open "Body shape" in the Pose panel to change the body's genderness (masculine to feminine), muscle, weight and height. Save a body shape as your default.
- Save and name your own body and arms preset positions to quickly come back to ones you use often
- Limbs now avoid collisions and clips. When colliding, the body parts will turn red. Releasing the movement will either shift the other body part or set the moved part to its maximum allowed position.
- Tap the head to make adjustments to the whole body
- Your screen stays on while the poser is open.
- A new rope icon appears in nav, ratings, and calendar views
- When saving a body preset, you can save the arms as a preset too (and the other way round).

## 2026.10.28.001
Share with other people who use nōtonawa! 
- Everything you share is encrypted on your device first, and the key is only in the link, so nōtonawa can't read it.
- The 'Your data' menu has "Shared by me": every share invite that hasn't ended, when it ends and how many times it's been opened, with Show code and Revoke. Revoking deletes it at once, photos too.
- Every share has a QR code and a Copy link button. Scan the code with a phone's camera to open it.

- Sharing profiles: 
  - Tap Share on your 'Me' profile to make an invite. Choose what goes in it, how long the invite lasts, whether one person or anyone with the link can use it, and whether you'd like to connect your accounts.
  - People now have two notes fields. "Private notes" is just for you and is never shared. On your own profile, "About me" is the part you can choose to share. On someone else's card, "About them, shared by them" shows what they shared, and only their next share changes it. Use this field to share about your modifications in rope, your likes and dislikes, etc.
  - Opening a profile share prompts to add them as a new person, or add it to someone already in your People. For an existing person you choose, field by field, whether to keep your data or take theirs. Your private notes about them stay as they are.
- Connecting accounts: 
  - Tick it on a profile invite to link your account with whoever accepts it. They have to consent on their side too. When someone accepts your invite, a banner lets you add them to a Person or make a new Person. A linked profile shows a link icon. 
  - Connecting lets nōtonawa's server see that the two accounts know each other, but never what's in either journal. It opens the way for later features with that person, like sending things inside the app and live plan sharing and messaging.
  - Remove a connection at any time from Your data > Connections. It's also removed if either of you deletes your account, and gives you the option to delete your shared 'About me' from their journals.

- Sharing ties, plans, and workshops:
  - Tap Share in its dialog and tick what to include, down to each field, drawings and poses, and photos and videos. The other person gets a copy. Changing yours later doesn't change theirs.
  - Opening a share link for a tie, plan or workshop: "Who is this?" asks who each person is in your journal (Me, one of your people, or a new person), and the same for the location and plans. Then "Add to my journal" adds it with its visuals. If it looks like one you already have, you can still add another copy.

- Various UI updates:
  - Edit dialogs now have their heading row icons: delete, archive or restore, share and close. Save changes stays muted until you've changed something, and closing with unsaved changes asks before discarding them.
  - The Ties, Plans and Education searches show just the keyword box, with the rest under "More options". The search cards and the Analytics filters take up a little less room.
  - Ties has an "Add a Tie" card at the top, like the other pages, and the new tie dialog is now called "Add a tie".
  - Pulling down on the page no longer reloads it. When an update is waiting, the app loads it as you unlock.
  - Logo and icon updates


## 2026.10.26.001
Lots of Model Poser updates!
- Drag an arm or a leg to move it. Put your finger on a hand, forearm, foot or shin and drag, and the shoulder and elbow (or hip and knee) bend to follow; drag an upper arm or thigh to swing it from the shoulder or hip. Joints never bend further than a body can. Dragging anywhere else still turns the view.
- Tap the number beside any slider to type an exact value. Numbers outside the slider's range are kept to its nearest end. Tap ▲ and ▼ beside its number to nudge it by one.
- Save your own body and arms positions: choose "Save this body as a preset…" or "Save these arms as a preset…" in the Body… and Arms… menus. They're listed under "My presets" in every pose, and "Manage my presets…" renames and deletes them. Their names are encrypted; the positions aren't, like poses.
- Bamboo: set its length (90 to 215 cm) and how far in from each end its two lines hang. The lines holding up the ring and bamboo now look like jute rope.
- Pencil: tap the pencil beside Rope to draw over the view, in the same colors and widths as ropes, with its own eraser. The marks go into the picture "Add to visuals" and download make, but aren't saved with the pose, and they hide when you turn the view.
- Tap a rope in Rope mode to choose it. 
  - A rope that goes from the body over the ring or bamboo and back is a see-saw: raise one end and the other drops to keep its length (untick See-saw if yours is tied off).
  - "Cinch from here", then tapping another upline, a rope or the body, ties a cinch: shorten it to draw the uplines together, and with "Move the body" ticked the body is drawn in with them.
  - On a bamboo, "Move along bamboo" slides where an upline is tied.
- Uplines now hang straight from the body to the ring or bamboo, and are easier to tap. Finish rope is outlined while a rope is being laid, as a reminder to finish it.

## 2026.10.23.001

- Poses: pose a 3D figure. Choose a position for the body (standing, kneeling, face down…) and for the arms (boxtie, tengu, tenshi…) separately, or tap a body part and move it with the sliders. Drag to turn the view, drag with two fingers to pan, and pinch to zoom.
- In Rope, tap the body point by point to lay a rope, and add a ring or bamboo for uplines, or a hashira to tie to. Undo and Redo go back over everything you've done.
- "Add to visuals" in the poser saves a picture of the pose as a photo attached to the tie, plan, or workshop. Caption, duplicate, copy and reorder poses like drawings, and line several up to show a sequence. You can also download a photo to your device.
- Poses aren't encrypted (their captions are). They're in your export, and come back when you import it.
- Visuals: photos and videos, drawings and poses now share one section on ties, plans and workshops, in whatever order you drag them into. Tap + to add a visual from a photo or video, a drawing, or the model poser. Each is outlined in its own color, and you can swipe through them in their details.

## 2026.10.22.001

- Drawings: tap + on "Drawings", under Photos and videos on a tie, plan or workshop, to draw with your finger, a pen or a mouse, in eight colors and three widths. The eraser removes a whole line, and Undo and Redo go back over everything you've done. Caption a drawing like a photo, edit it again later, or drag drawings into order.
- Duplicate a drawing to try a variation: the copy is edited on its own. Copy to… puts a copy on another tie, plan or workshop.
- Drawings aren't encrypted (their captions are), so don't write names in one. They're in your export, with a picture of each.
- When viewing in a browser, a banner will now appear with an install button or instructions

## 2026.10.20.006

- Education: a new tab (the graduation cap) for the workshops you attend and teach. Tap + on "Add a Workshop" to log one: its title, dates, location, educators, participants, how many attended, a rating, a description, notes, photos and videos, an album link and tags.
- Educators are picked from the people marked Educator in People. Mark your own profile as an educator to log the workshops you teach: they show under Taught, and the rest under Attended.
- Summary adds up what you've attended and taught: workshops, days, educators, locations, partners, attendees and ratings, with your most frequent educators and tags.
- The search on Education finds workshops by keyword, people, educators, locations, dates and tags, and narrows all three tabs.
- Workshop descriptions, notes and album links are encrypted like your other notes, and workshops are included when you export and import your data.

## 2026.10.20.005

- The app can be installed from the browser and appear on homescreens with other apps
- Photos: drag a photo to put it in order, with a mouse or with your finger (hold it still for a moment first, so swiping still scrolls). Move earlier and later are still in the photo viewer.
- Videos: add clips of up to 3 minutes to ties and plans, with the same + as photos (up to 5 a tie or plan). Each one is made smaller (480p) on your device, with its location and device details removed, and encrypted before it's uploaded, like your photos.
- Videos play in the viewer, with buttons to slow them down to as little as a quarter speed, or speed them up to double.

## 2026.10.20.004

- Analytics: the period, role and filters stay at the top of the screen as you scroll, and the numbers have a card of their own.
- Analytics has a map: a pin for each location your ties were at, if it has coordinates. Zoom with + and −, drag to move around, and tap a pin to see its ties. Pins close together join up until you zoom in.
- Analytics: Locations now comes before Days of the week.

## 2026.10.20.003

- Locations: tap + on "Add a Location" to add one in a pop-up form. Tap a name to edit it; Archive and Delete are there too.
- Locations can have a city, state or province and country, shown on their cards. Searching locations finds those too.
- Plans, People and Locations: the + now comes first on their "Add" cards.
- People: "Educator" now sits beside the Name, and "This is me" beside the form's title. Pronouns and social names no longer start with a capital letter as you type them.

## 2026.10.20.002

- People: tap + on "Add a Person" to add someone in a pop-up form. Tap a name to see their details; Archive and Delete are there too.
- People can have "Based in", social and scene names (FetLife, Instagram and more), and an "Educator" tick. Like notes, these are encrypted so only you can read them.
- People's cards show their pronouns, usual role, where they're based and their other names, with a cap for educators.
- Searching for people, on People, the tie form and the Ties search, finds their social and scene names too.

## 2026.10.20.001

- A welcome with a quick guide to the app. It shows each time you unlock until you tick "Don't show this again".
- "Bug and feedback" in the menu: tell us about a bug or an idea from inside the app, or email us to attach a screenshot.
- Plans: tap + on "Add a Plan" to add one in a pop-up form, like logging a tie. Edit opens the same form.
- Plans can be searched by keyword, plan type, tie type and tags.
- Each plan shows how many ties it's on and their average rating, and its form lists those ties: tap one to open it.

## 2026.10.19.001

- Every tie now has a type. Ties previously logged without one are now 'hashira': change any that should be something else.
- Plans can have a tie type and tags, like ties.
- Ties and plans can link to a photo album (Google Photos, iCloud or anywhere else). The link is encrypted, like your notes.
- Plan difficulty is chosen with rope hanks, and your default location stays at the top of Locations.
- "What's new" in the menu shows these notes again.

# Tag Pills

A Thunderbird addon that shows all tags as clickable pills at the top of the
message view. Filled pill = the displayed message has the tag; outlined pill =
it does not. Clicking toggles the tag on that message only. The first nine pills
show their shortcut digit.

- Tag order, names and colors come from Thunderbird's own prefs
  (`mailnews.tags.<key>.{tag,color,ordinal}`); the addon only reads them.
  Thunderbird's built-in `1`-`9` shortcuts follow the same `.ordinal` order.
- The row is `position: fixed` inside the message document and wraps onto
  several lines if needed; the message content starts below it.
- A tiny Experiment API registers a user stylesheet hiding Thunderbird's own
  tag row in `about:message`. If an update breaks the selector, the native row
  just reappears.

Requires Thunderbird 151+ (manifest `message_display_scripts`). Developed
against 161. The addon is unsigned: needs `xpinstall.signatures.required = false`.

## Build and install

    ./build.sh        # -> dist/tag-pills-<version>.xpi

Add-ons Manager > gear > Install Add-on From File.

## If Thunderbird's own tag row is still visible

Edit `HIDE_SELECTORS` in `src/background.js` (currently `#expandedtagsRow`, as of
Thunderbird 161). To find the right selector after a Thunderbird change, open
the addon's debug console (Add-ons > Debug Add-ons > Inspect) and run
`messenger.tagPillsStyle.dump()` with a message open; the output goes to the
Error Console.

## Layout

    src/manifest.json
    src/background.js               tag list, toggling, refresh notifications
    src/content.js                  pill row (shadow DOM, fixed position)
    src/experiment/                 stylesheet-only Experiment API

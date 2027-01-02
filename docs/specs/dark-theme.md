---
status: approved # draft | approved | implemented | superseded
phase: product
packages: [app]
evidence-date: 2027-01-02
---

# dark-theme: the app follows the phone's dark mode

## Problem

The app is always white, even when the phone is in dark mode. Someone who uses dark mode gets a bright screen at night, and the app looks out of place next to their others.

## Scope

**In:**

- Light and dark colours for everything the app draws: both screens, the tabs, messages and buttons.
- The colour of the status bar icons, which PR 91 fixed to dark.
- The launch screen (slice 2, added on 2027-01-02).

**Out:** (each item says where it goes instead)

- A switch in the app for light or dark → a later spec, if people ask for it.
- Any change to the light colours → not planned.

## Behaviour

- The app is dark when the phone is in dark mode, and light otherwise. If Android reports no setting, it is light.
- A change of the phone's setting shows at once. The app needs no restart, and a typed search and its results stay.
- The light theme looks exactly as it does today.
- Status bar icons are light on the dark theme and dark on the light theme.
- The launch screen shows the app icon on the theme's background: `#121212` when the phone is in dark mode, `#fff` otherwise.

| Used for                    | Light     | Dark      |
| --------------------------- | --------- | --------- |
| Background                  | `#fff`    | `#121212` |
| Text                        | `#111`    | `#eee`    |
| Quiet text, search border   | `#555`    | `#b0b0b0` |
| Links, selected tab, button | `#1a5fb4` | `#8ab4f8` |
| Text on the button          | `#fff`    | `#121212` |

The app's own screens need no setting in `app.json`; the launch screen does (`expo-splash-screen`). Expo's `userInterfaceStyle` is ignored on Android without `expo-system-ui`, and the app's Android theme already follows the phone.

## Acceptance criteria

Test files are in `packages/app/test/`.

- **AC-1:** Given the phone's setting `dark`, when the theme is chosen, then it is the dark column above with light status bar icons; given `light` or no setting, then it is the light column with dark icons. — `theme.test.ts`
- **AC-2:** Given either theme, then text, quiet text and links on the background, and the button's text on the button, each have a contrast of at least 4.5 to 1. — `theme.test.ts`
- **AC-3:** Given the dark theme, when "My shows" (with a show, notifications off and an error) and a search result row are drawn, then every text in them has a dark theme colour and none has a light theme colour. Given the source files in `src/`, then only `theme.ts` holds a colour value. — `theme.test.ts`
- **AC-4 (live procedure):** Given a new build on a phone, when a human switches the phone's dark mode on and off with the app open and a search on screen, then background, text, buttons, tabs and status bar icons change at once and are readable on both tabs, and the search stays. Build, in `packages/app`: `EAS_NO_VCS=1 pnpm exec eas build --profile preview --platform android`. — results recorded below after merge.
- **AC-5:** Given `app.json`, then `expo-splash-screen` has the light theme's background, the dark theme's background under `dark`, and the app icon as its image. — `launch-screen.test.ts`
- **AC-6 (live procedure):** Given a new build on a phone in dark mode, when a human closes the app fully and opens it, then there is no white flash: the launch screen is very dark grey with the app icon. In light mode it is white. Build as in AC-4. — results recorded below after merge.

## Slices

| #   | ACs                    | What ships                                                         | Est. core lines |
| --- | ---------------------- | ------------------------------------------------------------------ | --------------- |
| 1   | AC-1, AC-2, AC-3, AC-4 | Walking skeleton: the whole app follows the phone's light or dark. | 350             |
| 2   | AC-5, AC-6             | The launch screen follows the phone's light or dark.               | 150             |

Slice 1 is one slice, though it changes more than 4 source files: each only swaps its fixed colours for the theme's, and a half-dark app is unreadable. Slice 2 came from AC-4's phone check.

## Open questions

None open.

## Decisions

- 2027-01-02: Sam agreed to a dark theme that follows the phone's setting, with no separate switch to start.
- 2027-01-02: Sam approved this spec and its colours, with the very dark grey background, from a mockup of both screens.
- 2027-01-02: Sam saw the white flash on the phone and asked for a fix. It joins this spec as slice 2, instead of a later spec.

## Dependencies

- `docs/specs/first-version.md`, slices 3 to 11: the screens this colours.

## Live procedure results

- AC-4, 2027-01-02: pass. Sam installed a `preview` build made after PR 99 merged, on an Android phone. Sam confirmed that the colours change right away, that the search stays when dark mode is switched, and that the bottom bar is easy to see in light mode. Asked "Is everything readable in light mode and on the Search tab too?", with the clock and icons at the top named, Sam answered "Yes, both look right". Sam's screenshot shows "My shows" in dark mode: light text, buttons, tabs and status bar icons on the very dark grey. The phone uses gesture navigation, so Android's three navigation buttons are unchecked.

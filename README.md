# Cloud Rescue (G0474)

A single-screen 2D cyber strategy game. Move cloud services off failing servers before they go offline.

**Genre:** Cyber / Tech · **Difficulty:** Medium · **Built with:** HTML5 Canvas, CSS, vanilla JavaScript

## How to run

1. Put `index.html`, `style.css` and `script.js` in the same folder.
2. Open `index.html` in a modern web browser.

No installation, build step, backend or external API is needed.

## Controls

| Action | Desktop | Mobile |
|---|---|---|
| Move a service | Drag and drop it onto a server | Touch and drag |
| Alternative move | Click the service, then the server | Tap the service, then the server |
| Pause or resume | Pause button or `Esc` | Pause button |
| Restart level | Restart button | Restart button |
| Mute or unmute | Sound button | Sound button |

## Rules

- A transfer needs a healthy destination, a live link and enough free capacity.
- The number on a service is its size.
- Failing servers lose health over time.
- You win a level when every service on a failing or unstable server is safe.
- You lose if a server goes offline with services on it, or if time runs out.

## Levels

| Level | Time | Servers | What to expect |
|---|---|---|---|
| 1. Basic Cloud Rescue | 90 s | 3 | One failing server and all links open |
| 2. Advanced Cloud Rescue | 75 s | 6 | Links change every 10 s, two failing servers and one that fails at 20 s |

Level 2 unlocks after you finish Level 1. In Level 2, dashed amber lines preview the next links 3 seconds before they change.

## Scoring

| Event | Points |
|---|---|
| Rescue a service | 100 × service size |
| Invalid move | −25 (score never drops below 0) |
| Time bonus | 10 × seconds left (rounded up) |
| Efficiency bonus | Up to 500, reduced by 100 for each move beyond the number of at-risk services |

## Project structure

| File | Purpose |
|---|---|
| `index.html` | Page layout, HUD and canvas |
| `style.css` | Interface, menus and responsive styling |
| `script.js` | Levels, input, transfers, rendering, sound and game loop |

## Saved progress

The Level 2 unlock is stored in the browser’s `localStorage` under the key `g0474`. Clearing site data locks Level 2 again.
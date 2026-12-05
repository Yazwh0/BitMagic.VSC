# BitMagic extension icons

Every BitMagic extension has the same icon: this folder's `butterfly.png` with the extension's name along the
bottom. Make them with `make-icon.sh`, so they all match:

```
./make-icon.sh Prog8 path/to/icon.png
```

It needs Git Bash (or any bash) and Edge or Chrome, which it runs headless to draw the icon. Set `BROWSER_EXE`
if it can't find one.

## The look

- 128 x 128 PNG with transparency.
- `butterfly.png`, scaled to fill the square.
- The label in bold Arial at **29px, the same size on every icon**, white, with a 7px black outline (round
  joins) and a soft black shadow (blur 5). Centred, with its baseline 6px above the bottom.
- The label has to fit in 118px across at 29px. Oscar64 is the longest so far, and only just fits. The script
  stops with an error for a label that's too wide, rather than shrinking it: pick a shorter label instead.
- A soft edge: the outermost pixels are half transparent, the corners a quarter.

All of that is in `make-icon.html`. Change it there, and remake every icon.

## The labels in use

| Extension | Label | Icon |
|-|-|-|
| BitMagic X16 BASIC | `BASIC` | BitMagic.X16Basic: `icon.png` and `vscode/icon.png` |
| BitMagic X16 Oscar64 | `Oscar64` | BitMagic.X16Oscar64: `icon.png` and `vscode/icon.png` |
| BitMagic X16 Prog8 | `Prog8` | BitMagic.X16Prog8: `icon.png` and `vscode/icon.png` |
| BitMagic X16 Remote | `Remote` | BitMagic.X16Remote: `icon.png` and `vscode/icon.png` |
| BitMagic X16 Documentation | `Docs` | BitMagic.X16Documentation: `icon.png` |

The main BitMagic extension uses `butterfly.png` itself, with no label.

## The activity bar icon

The **BitMagic X16** activity bar button, shared by the extensions that have views, uses a single-colour
version of the butterfly: `media/icon.svg` in BitMagic.X16Documentation. Copy that file; don't redraw it.

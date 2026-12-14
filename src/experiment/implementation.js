"use strict";

// Experiment API: registers a user stylesheet that hides Thunderbird's own tag
// row in about:message. Touches no other behaviour. If a Thunderbird update
// changes the selector, the only effect is that the native row reappears.

var { ExtensionCommon } = ChromeUtils.importESModule(
  "resource://gre/modules/ExtensionCommon.sys.mjs"
);


// All about:message documents currently open (3-pane preview, message tabs,
// standalone message windows).
function aboutMessageDocs() {
  const docs = [];
  for (const win of Services.wm.getEnumerator(null)) {
    let contexts;
    try {
      contexts = win.browsingContext.getAllBrowsingContextsInSubtree();
    } catch (e) {
      continue;
    }
    for (const bc of contexts) {
      const doc = bc.window?.document;
      if (doc && String(doc.documentURI).startsWith("about:message")) {
        docs.push(doc);
      }
    }
  }
  return docs;
}

function isTransparent(color) {
  if (!color || color === "transparent") return true;
  const m = /^rgba\(.*,\s*([\d.]+)\)$/.exec(color);
  return !!m && parseFloat(m[1]) === 0;
}

var tagPillsStyle = class extends ExtensionCommon.ExtensionAPI {
  // State lives on the instance, not in getAPI()'s closure: Thunderbird may
  // restart the background script (calling getAPI again) during a session, and
  // a per-call closure would then forget what was already registered.
  _sheetService() {
    return Cc["@mozilla.org/content/style-sheet-service;1"].getService(
      Ci.nsIStyleSheetService
    );
  }

  _unregister() {
    const sss = this._sheetService();
    const type = sss.USER_SHEET;
    if (this._uri) {
      // Remove every registered copy, not just one.
      while (sss.sheetRegistered(this._uri, type)) {
        sss.unregisterSheet(this._uri, type);
      }
    }
    this._uri = null;
  }

  getAPI(context) {
    const self = this;
    return {
      tagPillsStyle: {
        async hide(selectors) {
          self._unregister();
          if (!selectors?.length) return;
          const css =
            `@-moz-document url-prefix("about:message") {\n` +
            `  ${selectors.join(",\n  ")} { display: none !important; }\n}\n`;
          self._uri = Services.io.newURI(
            "data:text/css;charset=utf-8," + encodeURIComponent(css)
          );
          self._sheetService().loadAndRegisterSheet(
            self._uri,
            Ci.nsIStyleSheetService.USER_SHEET
          );
        },

        // Colors of the real header pane, plus the look of a native tag pill
        // (remembered from the last time one was on screen).
        async headerStyle() {
          try {
            for (const doc of aboutMessageDocs()) {
              const win = doc.defaultView;
              const start =
                doc.getElementById("messageHeader") ?? doc.body;
              let background = null;
              for (let e = start; e; e = e.parentElement) {
                const c = win.getComputedStyle(e).backgroundColor;
                if (!isTransparent(c)) {
                  background = c;
                  break;
                }
              }
              const color = win.getComputedStyle(start).color;
              const tagEl = doc.querySelector("#expandedtagsBox .tag");
              if (tagEl) {
                const cs = win.getComputedStyle(tagEl);
                // The native row is hidden, so its used height is unavailable.
                // Measure a probe that carries the same text metrics instead.
                const probe = doc.createElement("span");
                probe.textContent = "Ag";
                probe.style.cssText =
                  "position:fixed;visibility:hidden;display:inline-block;box-sizing:border-box;" +
                  `padding:${cs.padding};font-size:${cs.fontSize};font-weight:${cs.fontWeight};` +
                  `font-family:${cs.fontFamily};line-height:${cs.lineHeight};` +
                  `border:${cs.borderTopWidth} solid transparent;`;
                (doc.body ?? doc.documentElement).append(probe);
                const height = Math.round(probe.getBoundingClientRect().height);
                probe.remove();
                // Spacing between native pills: the parent's gap, else the pill's margin.
                const parent = tagEl.parentElement && win.getComputedStyle(tagEl.parentElement);
                const gapOf = (v) => (v && v !== "normal" ? v : null);
                self._tagStyle = {
                  borderRadius: cs.borderRadius,
                  padding: cs.padding,
                  fontSize: cs.fontSize,
                  fontWeight: cs.fontWeight,
                  fontFamily: cs.fontFamily,
                  height: height > 0 ? `${height}px` : null,
                  columnGap: gapOf(parent?.columnGap) ?? cs.marginRight,
                  rowGap: gapOf(parent?.rowGap) ?? cs.marginBottom,
                };
              }
              return { background, color, tag: self._tagStyle ?? null };
            }
          } catch (e) {
            console.error("Tag Pills: headerStyle failed", e);
          }
          return null;
        },

        async unhide() {
          self._unregister();
        },

        // Debug helper: logs every element in any about:message document whose
        // id or class mentions "tag", so the right selector can be found.
        async dump() {
          const lines = [];
          for (const win of Services.wm.getEnumerator(null)) {
            let contexts;
            try {
              contexts = win.browsingContext.getAllBrowsingContextsInSubtree();
            } catch (e) {
              continue;
            }
            for (const bc of contexts) {
              const doc = bc.window?.document;
              if (!doc || !String(doc.documentURI).startsWith("about:message")) {
                continue;
              }
              for (const el of doc.querySelectorAll("[id*='tag' i], [class*='tag' i]")) {
                lines.push(
                  `<${el.localName}> id="${el.id}" class="${el.getAttribute("class") ?? ""}"` +
                    ` hidden=${el.hidden} parent=<${el.parentElement?.localName}` +
                    ` id="${el.parentElement?.id}">`
                );
              }
            }
          }
          Services.console.logStringMessage(
            "Tag Pills dump:\n" + (lines.join("\n") || "(no tag-like elements found; open a message first)")
          );
        },
      },
    };
  }

  onShutdown() {
    this._unregister();
  }
};

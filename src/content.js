// Tag Pills: content script, injected into every displayed message.
// Draws a fixed row of tag pills at the top of the message view.
(() => {
	"use strict";
	if (window.top !== window || window.__tagPills) return;
	window.__tagPills = true;

	const api = globalThis.messenger ?? globalThis.browser;

	const host = document.createElement("div");
	host.id = "tag-pills-host";
	host.style.cssText =
		"all:initial !important; position:fixed !important; top:0 !important; left:0 !important;" +
		"right:0 !important; z-index:2147483647 !important; display:none !important;";
	const root = host.attachShadow({ mode: "closed" });

	const style = document.createElement("style");
	style.textContent = `
    :host { color-scheme: light dark; }
    .bar {
      box-sizing: border-box;
      display: flex; flex-wrap: wrap; gap: var(--rg, 3px) var(--cg, 3px);
      padding: 5px 8px;
      background: var(--hdr-bg, Canvas); color: var(--hdr-fg, CanvasText);
      border-bottom: 1px solid color-mix(in srgb, var(--hdr-fg, CanvasText) 20%, transparent);
      font: 12px/1.4 system-ui, sans-serif;
    }
    .pill {
      all: unset; box-sizing: border-box; cursor: pointer;
      display: inline-flex; align-items: center; height: var(--h, 22px);
      border: 1px solid var(--c); border-radius: var(--r, 3px);
      padding: 0 var(--padx, 8px); color: var(--hdr-fg, CanvasText); background: transparent;
      font-size: var(--fs, 13px); font-weight: var(--fw, normal); font-family: var(--ff, system-ui, sans-serif);
      white-space: nowrap; user-select: none;
    }
    .pill:hover { background: color-mix(in srgb, var(--c) 22%, transparent); }
    .pill.on, .pill.on:hover { background: var(--c); color: var(--on); }
    .pill:focus-visible { outline: 2px solid Highlight; outline-offset: 1px; }
    /* Superscript digit: out of the line flow, so it cannot change pill height. */
    .d {
      font-size: .65em; line-height: 0; opacity: .75; margin-right: 2px;
      position: relative; top: -.45em; font-variant-numeric: tabular-nums;
    }
    @media (prefers-color-scheme: dark) {
      .pill.black { border-color: GrayText; }
      .pill.black.on { background: #000; color: #fff; }
    }
    @media print {
      .bar { display: none; }
    }
  `;
	const bar = document.createElement("div");
	bar.className = "bar";
	root.append(style, bar);

	// Makes room for the bar above the message. A screen-only stylesheet rather
	// than inline styles, so that printouts get no blank space.
	const pageStyle = document.createElement("style");

	let messageId = null;

	function luminance(hex) {
		const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
		if (!m) return 0;
		const [r, g, b] = [0, 2, 4].map((i) => {
			const c = parseInt(m[1].slice(i, i + 2), 16) / 255;
			return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
		});
		return 0.2126 * r + 0.7152 * g + 0.0722 * b;
	}

	function setPadding() {
		const h =
			host.style.display === "none"
				? 0
				: Math.ceil(host.getBoundingClientRect().height);
		pageStyle.textContent = h
			? `@media screen { :root { padding-top: ${h}px !important; scroll-padding-top: ${h}px !important; } }`
			: "";
	}

	// Copy the colors of Thunderbird's real header and, when known, the shape and
	// text of its native tag pills. Anything missing falls back to defaults.
	function applyHeaderStyle(h) {
		const set = (name, value) =>
			value
				? bar.style.setProperty(name, value)
				: bar.style.removeProperty(name);
		set("--hdr-bg", h?.background);
		set("--hdr-fg", h?.color);
		set("--r", h?.tag?.borderRadius);
		// Horizontal padding only; height is set explicitly so filled and outlined pills match.
		set(
			"--padx",
			h?.tag?.padding?.split(" ")[1] ?? h?.tag?.padding?.split(" ")[0],
		);
		set("--h", h?.tag?.height);
		set("--cg", h?.tag?.columnGap);
		set("--rg", h?.tag?.rowGap);
		set("--fs", h?.tag?.fontSize);
		set("--fw", h?.tag?.fontWeight);
		set("--ff", h?.tag?.fontFamily);
	}

	// Rebuilding the buttons between a mousedown and mouseup drops the click
	// (the pressed element is gone), so only re-render when something changed.
	let lastSignature = null;

	function render(state) {
		const signature = JSON.stringify(state);
		if (signature === lastSignature) return;
		lastSignature = signature;
		if (!state) {
			messageId = null;
			host.style.setProperty("display", "none", "important");
			setPadding();
			return;
		}
		messageId = state.messageId;
		applyHeaderStyle(state.header);
		const active = new Set(state.active);
		bar.replaceChildren(
			...state.tags.map((t, i) => {
				const b = document.createElement("button");
				const lum = luminance(t.color);
				b.type = "button";
				b.className =
					"pill" +
					(active.has(t.key) ? " on" : "") +
					(lum < 0.02 ? " black" : "");
				b.style.setProperty("--c", t.color);
				b.style.setProperty("--on", lum > 0.4 ? "#000" : "#fff");
				b.setAttribute("aria-pressed", String(active.has(t.key)));
				if (i < 9) {
					const d = document.createElement("span");
					d.className = "d";
					d.textContent = String(i + 1);
					b.append(d);
				}
				b.append(t.tag);
				b.addEventListener("click", () => onClick(t.key));
				return b;
			}),
		);
		host.style.setProperty("display", "block", "important");
		setPadding();
	}

	async function onClick(key) {
		if (messageId === null) return;
		try {
			await api.runtime.sendMessage({ type: "toggle", messageId, key });
		} catch (e) {
			console.error("Tag Pills: toggle failed", e);
		}
		refresh();
	}

	async function refresh() {
		try {
			render(await api.runtime.sendMessage({ type: "get" }));
		} catch (e) {
			console.error("Tag Pills: refresh failed", e);
		}
	}

	new ResizeObserver(setPadding).observe(host);
	api.runtime.onMessage.addListener((msg) => {
		if (msg?.type === "refresh") refresh();
	});
	window.addEventListener("focus", refresh);

	document.documentElement.append(pageStyle, host);
	refresh();
})();

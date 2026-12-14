// Tag Pills: background script.
//
// Responsibilities:
//  * answer the content script's requests (list of tags + tags of the displayed message)
//  * toggle a tag on exactly the message that the pill row is showing
//  * tell open message views to refresh when tags change anywhere
//  * ask the Experiment to hide Thunderbird's own tag row in the header

// Thunderbird's own tag row in the message header (found with dump()):
// <div id="expandedtagsRow"> inside <header id="messageHeader">.
const HIDE_SELECTORS = ["#expandedtagsRow"];

// Thunderbird sorts by .ordinal and falls back to the key when it is empty.
function sortKey(t) {
  return t.ordinal || t.key;
}

async function listTags() {
  const tags = await messenger.messages.tags.list();
  return tags
    .slice()
    .sort((a, b) => (sortKey(a) < sortKey(b) ? -1 : sortKey(a) > sortKey(b) ? 1 : 0))
    .map((t) => ({ key: t.key, tag: t.tag, color: t.color }));
}

async function displayedMessage(sender) {
  let tabId = sender?.tab?.id;
  if (tabId === undefined) {
    const [tab] = await messenger.tabs.query({ active: true, currentWindow: true });
    tabId = tab?.id;
  }
  if (tabId === undefined) return null;
  const result = await messenger.messageDisplay.getDisplayedMessages(tabId);
  const messages = Array.isArray(result) ? result : result?.messages ?? [];
  return messages.length === 1 ? messages[0] : null;
}

async function getState(sender) {
  const message = await displayedMessage(sender);
  if (!message || message.external) return null;
  const [tags, fresh, header] = await Promise.all([
    listTags(),
    messenger.messages.get(message.id),
    messenger.tagPillsStyle.headerStyle().catch(() => null),
  ]);
  return { messageId: message.id, tags, active: fresh.tags ?? [], header };
}

async function toggle(messageId, key) {
  const message = await messenger.messages.get(messageId);
  const current = new Set(message.tags ?? []);
  if (current.has(key)) current.delete(key);
  else current.add(key);
  const active = [...current];
  await messenger.messages.update(messageId, { tags: active });
  return { active };
}

messenger.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.type === "get") return getState(sender);
  if (msg?.type === "toggle") return toggle(msg.messageId, msg.key);
  return undefined;
});

async function refreshAllViews() {
  const tabs = await messenger.tabs.query({});
  for (const tab of tabs) {
    // Only mail and message tabs can show our pill row. Sending to other tab
    // types (address book, settings, ...) can throw synchronously inside
    // Thunderbird, so skip them and guard the call as well.
    if (tab.type !== undefined && tab.type !== "mail" && tab.type !== "messageDisplay") {
      continue;
    }
    try {
      await messenger.tabs.sendMessage(tab.id, { type: "refresh" });
    } catch (e) {
      // No pill row in that tab (yet); nothing to refresh.
    }
  }
}

messenger.messages.onUpdated.addListener(refreshAllViews);
messenger.messages.tags.onUpdated?.addListener(refreshAllViews);

messenger.tagPillsStyle.hide(HIDE_SELECTORS).catch((e) => console.error("Tag Pills: hide failed", e));

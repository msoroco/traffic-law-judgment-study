'use strict';

const CHOICES = ["Compliant", "Violating", "Not applicable", "Cannot assess"];
const VERDICT = {Compliant: "compliant", Violating: "violation", "Not applicable": "not_applicable", "Cannot assess": ""};
const LABEL = {compliant: "Compliant", violation: "Violating", not_applicable: "Not applicable"};

const $ = (id) => document.getElementById(id);
let session = null;
let cursor = null;
let clip = null;
let busy = false;

function endpoint() {
  const url = window.STUDY_CONFIG && window.STUDY_CONFIG.sheetEndpoint;
  return typeof url === "string" && url.startsWith("https://script.google.com/macros/s/") ? url : "";
}
function hex(bytes) {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), value => value.toString(16).padStart(2, "0")).join("");
}
function jsonp(params) {
  const callback = "__study_" + hex(8);
  const url = new URL(endpoint());
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
  url.searchParams.set("callback", callback);
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const timer = setTimeout(() => { cleanup(); reject(new Error("The study sheet did not answer.")); }, 20000);
    function cleanup() {
      clearTimeout(timer);
      delete window[callback];
      script.remove();
    }
    window[callback] = (result) => { cleanup(); resolve(result); };
    script.onerror = () => { cleanup(); reject(new Error("The study sheet could not be reached.")); };
    script.src = url.toString();
    document.head.append(script);
  });
}
function nameOf() {
  return $("name").value.trim().replace(/\s+/g, " ").replace(/[/\\:\u0000]/g, " ").trim();
}
function testing(name) { return name.toLowerCase() === "testing"; }
function say(text) { $("message").textContent = text || ""; }
function labelledCount(history) {
  return (history || []).filter(row => row.verdict).length;
}
function showProgress(name, history) {
  const count = labelledCount(history);
  $("progress").hidden = false;
  $("progress").textContent = "You have labelled " + count + (count === 1 ? " video." : " videos.");
  $("name").disabled = true;
}

async function loadSession(options = {}) {
  const name = nameOf();
  if (!name) { say("Enter your name."); return; }
  if (!endpoint()) { say("The study sheet is not connected yet."); return; }
  say(options.quiet ? "" : "Loading a clip…");
  const result = await jsonp({action: "session", name});
  if (!result || !result.ok) throw new Error((result && result.error) || "Could not open a clip.");
  session = result;
  showProgress(name, result.history);
  if (!result.frontier && !(result.history || []).length) {
    $("study").hidden = true;
    say("No more clips are waiting for you right now. Thank you!");
    return;
  }
  const history = result.history || [];
  const ids = history.map(row => row.trial_id);
  if (result.frontier && !ids.includes(result.frontier)) ids.push(result.frontier);
  if (options.keep && cursor != null) cursor = Math.max(0, Math.min(cursor, ids.length - 1));
  else cursor = ids.length - 1;
  await showCursor();
}

function reviewClipId() {
  const id = new URLSearchParams(location.search).get("clip") || "";
  return /^t-[0-9a-f]{16}$/.test(id) ? id : "";
}

async function presentClip(trialId) {
  const response = await fetch("./clips/" + trialId + ".json", {cache: "no-cache"});
  if (!response.ok) throw new Error("This clip is not on the site.");
  clip = await response.json();
  $("study").hidden = false;
  $("video-name").textContent = "Video " + clip.video;
  $("preview").hidden = clip.review_status !== "pending";
  const law = clip.law || {};
  const lawBox = $("law");
  lawBox.hidden = false;
  lawBox.replaceChildren();
  const kicker = document.createElement("div");
  kicker.className = "kicker";
  kicker.textContent = [law.id, law.title, law.source].filter(Boolean).join(" · ");
  const text = document.createElement("p");
  text.textContent = law.text || "";
  lawBox.append(kicker, text);
  const notes = $("notes");
  const body = $("notes-body");
  body.replaceChildren();
  (clip.limitations || []).forEach(note => {
    const line = document.createElement("p");
    line.textContent = note;
    body.append(line);
  });
  notes.hidden = !(clip.limitations || []).length;
  window.mountPlayer(clip.player);
  return clip;
}

async function showCursor() {
  const history = session.history || [];
  const ids = history.map(row => row.trial_id);
  if (session.frontier && !ids.includes(session.frontier)) ids.push(session.frontier);
  const trialId = ids[cursor];
  const saved = history.find(row => row.trial_id === trialId) || null;
  const atFrontier = trialId === session.frontier && !saved;
  say("Loading the clip…");
  await presentClip(trialId);
  const choices = $("choices");
  choices.replaceChildren();
  const prior = saved && saved.status === "skipped" ? "Cannot assess" : LABEL[saved && saved.verdict];
  CHOICES.forEach(choice => {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "choice";
    input.value = choice;
    input.checked = choice === prior;
    label.append(input, document.createTextNode(choice));
    choices.append(label);
  });
  $("reason").value = (saved && saved.reasoning) || "";
  const canStep = cursor < ids.length - 1;
  const showBack = testing(nameOf()) && cursor > 0;
  $("back").hidden = !showBack;
  $("earlier").hidden = !(testing(nameOf()) && !atFrontier);
  $("forward").textContent = atFrontier ? "Save and next" : "Next";
  $("forward").hidden = !(atFrontier || canStep);
  $("forward").dataset.mode = atFrontier ? "save" : "next";
  say("");
}

async function saveAndNext() {
  const selected = document.querySelector('input[name="choice"]:checked');
  const reason = $("reason").value.trim();
  if (!selected) { say("Select an answer."); return; }
  if (selected.value === "Cannot assess" && !reason) { say("Cannot assess needs a brief reason."); return; }
  const body = {
    name: nameOf(),
    trial_id: clip.trial_id,
    status: selected.value === "Cannot assess" ? "skipped" : "completed",
    verdict: VERDICT[selected.value],
    reasoning: reason
  };
  say("Saving…");
  await fetch(endpoint(), {
    method: "POST", mode: "no-cors", cache: "no-store",
    headers: {"Content-Type": "text/plain;charset=UTF-8"},
    body: JSON.stringify(body)
  });
  let saved = false;
  for (let attempt = 0; attempt < 8; attempt++) {
    const result = await jsonp({action: "saved", name: body.name, trial_id: body.trial_id});
    if (result && result.saved) { saved = true; break; }
    await new Promise(resolve => setTimeout(resolve, 800));
  }
  if (!saved) throw new Error("The answer was not stored. Press Save and next again.");
  cursor = null;
  await loadSession();
}

$("name").addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    loadSession().catch(error => say(error.message));
  }
});
$("name").addEventListener("change", () => {
  if (!$("name").disabled) loadSession().catch(error => say(error.message));
});
document.getElementById("back").addEventListener("click", () => {
  if (busy || cursor == null || cursor < 1) return;
  cursor -= 1;
  showCursor().catch(error => say(error.message));
});
const linkedClip = reviewClipId();
if (linkedClip) {
  $("name").closest("label").hidden = true;
  $("judgment").hidden = true;
  say("Loading the clip…");
  presentClip(linkedClip).then(() => say("")).catch(error => say(error.message));
}

document.getElementById("judgment").addEventListener("submit", (event) => {
  event.preventDefault();
  if (busy || $("forward").hidden) return;
  busy = true;
  $("forward").disabled = true;
  const job = $("forward").dataset.mode === "save"
    ? saveAndNext()
    : (cursor += 1, showCursor());
  Promise.resolve(job).catch(error => say(error.message)).finally(() => {
    busy = false;
    $("forward").disabled = false;
  });
});

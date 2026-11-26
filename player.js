'use strict';

const GLOSSARY = {
  "kin.speed": ["Speed", "How fast the body is moving: the magnitude of its velocity. The page shows this in miles per hour."],
  "kin.position": ["Position", "Where the body's reference point is, in the world frame of the map. The two numbers are the horizontal coordinates. This is not a gap to another vehicle."],
  "ego_along": ["Distance to the ego", "The signed distance from the subject vehicle's reference point to this vehicle's reference point, measured along the direction the subject is traveling. Positive means this vehicle is ahead of the subject. Negative means it is behind. This is not the recorded body-to-body gap: that gap is the distance between the nearest points of the two bodies."],
  "kin.heading": ["Heading", "The direction the body points, shown as an angle in the world frame. It is not a compass bearing and it is not the curvature of the road."],
  "kin.path_length": ["Distance traveled", "How far the body has traveled along its own path since the start of the recording. The value only increases."],
  "rel.surface_gap": ["Gap", "The distance between the nearest points of two bodies. Zero means they touch or overlap. Along is the part of that separation in the direction the subject faces. Across is the part to the side. A negative component is treated as unknown and is not shown."],
  "st.sight_distance": ["Sight distance", "How far along the road two drivers at this place could see each other, from either driver's eye to the other vehicle's body. It comes from the road itself, such as a crest, a bend, or something blocking the view, whether or not a vehicle is actually there. It ignores visibility: fog, dust, and smoke are not part of this distance."],
  "env.visibility": ["Visibility", "How clear the air is, from fog, dust, or smoke. It ignores sight distance, including whether other vehicles could be seen along the road. In these recordings the number is the last step on a coarse grid (about 33, 82, 164, 328, 656, or 1,312 ft) that still looked clear, not a precise cutoff."],
  "st.lane_width": ["Lane width", "The width of the lane at the vehicle's position."],
  "st.curvature": ["Curvature", "How sharply the roadway bends at the vehicle, regardless of which way it bends. A straight road has no curvature. This is the road's bend, not the vehicle's own turning."],
  "st.grade": ["Grade", "The slope of the roadway where the vehicle is, along the direction it faces. Uphill is positive and downhill is negative. Shown as a percent. It does not say where a crest is."],
  "sig.turn_indicator": ["Turn signal", "Whether the turn indicator is off, left, or right. While one is lit, the distance shown is how far the vehicle has traveled since that signal came on. The distance resets when the signal turns off or changes side. The signal is not the turn itself."],
  "sig.brake_lamp": ["Brake lights", "Whether the brake lamps are lit. While they are lit, the distance shown is how far the vehicle has traveled since they came on. The distance resets when they go out. Lit lamps are not the same thing as slowing down or being stopped."],
  "rel.occupies": ["In a region", "The vehicle's footprint overlaps a lane or another marked region, such as a crosswalk, shoulder, or intersection."],
  "rel.visible": ["Visible", "There is an unobstructed line of sight from one road user to the other's body. This is not a distance, not the sight distance of the place, and not how clear the air is."],
  "env.precipitation": ["Precipitation", "Rain or snow is falling."],
  "env.wet_road": ["Wet road", "The road surface is wet or has standing water."],
  "env.ice_or_snow": ["Ice or snow", "The road surface is icy or covered with snow."],
  "env.dry": ["Dry", "No precipitation, wet road, or ice or snow was recorded for this scene."],
  "ru.motor_vehicle": ["Motor vehicle", "A self-propelled vehicle other than a rail vehicle. Bicycles, electric bicycles, and electric scooters are not included when the source classes them separately."],
  "ru.pedestrian": ["Pedestrian", "A person on foot."],
  "ru.bicycle": ["Bicycle", "A bicycle, as the source classes it, rather than a motor vehicle."],
  "assumption": ["Authored assumption", "A fact supplied with the recording, not measured from the pictures. It is true or false for the whole clip. Unknown is not the same as false."]
};

const FT = 3.280839895013123;
const MI = 5280;
const MPH = 2.2369362920544;

function studyNum(value, digits) {
  const text = Number(value).toFixed(digits);
  return text.startsWith("-") ? "−" + text.slice(1) : text;
}
function studyLen(meters) {
  const feet = Number(meters) * FT;
  const mag = Math.abs(feet);
  if (mag >= MI) return studyNum(feet / MI, mag >= MI * 10 ? 1 : 2) + " mi";
  return studyNum(feet, mag >= 100 ? 0 : 1) + " ft";
}
function studySignedLen(meters) {
  const body = studyLen(meters);
  return Number(meters) > 0 ? "+" + body : body;
}
function studyText(channel, value) {
  if (value == null) return "";
  if (channel.kind === "speed") return studyNum(value * MPH, 1) + " mph";
  if (channel.kind === "gap") {
    if (typeof value === "number") return studyLen(value);
    const bits = [];
    if (value[0] != null) bits.push(studyLen(value[0]) + " along");
    if (value[1] != null && Math.abs(Number(value[1])) >= 0.15) bits.push(studyLen(value[1]) + " across");
    return bits.join(" · ");
  }
  if (channel.kind === "position") {
    let text = studyLen(value[0]) + ",  " + studyLen(value[1]);
    if (value.length > 2 && value[2] != null) text += " (" + studySignedLen(value[2]) + ")";
    return text;
  }
  if (channel.kind === "signal") {
    const which = String(value[0]);
    const dist = value[1] == null ? "" : studyLen(value[1]);
    const name = which === "on" ? "" : which.charAt(0).toUpperCase() + which.slice(1);
    return name && dist ? name + " · " + dist : name || dist;
  }
  if (channel.kind === "heading") return Math.round(value) + "°";
  if (channel.kind === "grade") {
    const percent = value * 100;
    if (!(Math.abs(percent) >= 0.05)) return "0.0%";
    return (percent > 0 ? "+" : "−") + Math.abs(percent).toFixed(1) + "%";
  }
  if (channel.kind === "meters") return studyLen(value);
  if (channel.kind === "state") {
    const text = String(value);
    return text.charAt(0).toUpperCase() + text.slice(1);
  }
  if (channel.kind === "flag") return value ? "Yes" : "";
  if (channel.kind === "bool") return value ? "Yes" : "No";
  return String(value);
}

let studyFollow = 0;

window.mountPlayer = function mountPlayer(model) {
  const root = document.getElementById("study-player");
  const video = document.getElementById("study-video");
  const clock = document.getElementById("study-clock");
  const dot = document.getElementById("study-dot");
  const live = document.getElementById("study-live");
  const crowd = document.getElementById("study-crowd");
  const steady = document.getElementById("study-steady");
  const drawer = document.getElementById("study-define");
  live.replaceChildren();
  crowd.replaceChildren();
  steady.replaceChildren();
  const generation = ++studyFollow;
  const channels = (model.live || []).map(channel => ({...channel}));
  let who = "";
  for (const channel of channels) {
    const parent = channel.compact ? crowd : live;
    if (!channel.compact && channel.who !== who) {
      who = channel.who;
      const heading = document.createElement("div");
      heading.className = "who";
      heading.textContent = channel.who;
      heading.dataset.who = channel.who;
      parent.append(heading);
    }
    const row = document.createElement("div");
    row.className = channel.hero ? "row hero" : (channel.compact ? "row compact" : "row");
    row.dataset.who = channel.who;
    const strong = document.createElement("span");
    strong.className = "num";
    const wrap = document.createElement("span");
    wrap.className = "numwrap";
    wrap.append(strong);
    const label = document.createElement("span");
    label.className = "label";
    label.textContent = channel.compact ? channel.who : channel.label;
    if (channel.atom) label.dataset.atom = channel.atom;
    if (channel.compact) row.append(wrap, label);
    else row.append(label, wrap);
    parent.append(row);
    channel.row = row;
    channel.num = strong;
  }
  if (!crowd.children.length) crowd.hidden = true;
  else crowd.hidden = false;
  (model.steady || []).forEach((item, index) => {
    if (index) steady.append(" · ");
    const chip = document.createElement("span");
    chip.textContent = item && item.text != null ? item.text : String(item);
    if (item && item.atom) {
      chip.className = "atom";
      chip.dataset.atom = item.atom;
    }
    steady.append(chip);
  });
  document.getElementById("study-note").textContent = model.note || "";
  let hideDef = 0;
  function showDef(id) {
    const item = GLOSSARY[id];
    if (!item) return;
    clearTimeout(hideDef);
    drawer.hidden = false;
    drawer.querySelector(".def-id").textContent = id;
    drawer.querySelector("h3").textContent = item[0];
    drawer.querySelector(".def-body").textContent = item[1];
  }
  function queueHide() { hideDef = setTimeout(() => { drawer.hidden = true; }, 280); }
  root.querySelectorAll("[data-atom]").forEach(el => {
    el.onmouseenter = () => showDef(el.dataset.atom);
    el.onfocus = () => showDef(el.dataset.atom);
    el.onmouseleave = queueHide;
  });
  drawer.onmouseenter = () => clearTimeout(hideDef);
  drawer.onmouseleave = queueHide;
  function sample(channel, frame) {
    if (Object.prototype.hasOwnProperty.call(channel, "hold")) return channel.hold;
    if (!channel.values || frame == null) return null;
    return channel.values[frame];
  }
  function paint() {
    if (generation !== studyFollow) return;
    const t = video.currentTime || 0;
    const minutes = Math.floor(t / 60);
    const seconds = t - minutes * 60;
    clock.textContent = minutes + ":" + seconds.toFixed(1).padStart(4, "0");
    dot.classList.toggle("on", !video.paused && !video.ended);
    const frame = model.fps ? Math.max(0, Math.min((model.frames || 1) - 1, Math.floor(t * model.fps + 1e-6))) : null;
    const visible = {};
    for (const channel of channels) {
      const value = sample(channel, frame);
      const shown = studyText(channel, value);
      const on = !!shown && frame != null;
      channel.row.hidden = !on;
      if (on) visible[channel.who] = true;
      if (on && channel.num.textContent !== shown) channel.num.textContent = shown;
    }
    root.querySelectorAll(".who").forEach(heading => { heading.hidden = !visible[heading.dataset.who]; });
  }
  function kick() {
    video.muted = true;
    const pending = video.play();
    if (pending && pending.catch) pending.catch(() => {});
  }
  function follow() {
    if (generation !== studyFollow || !video.isConnected) return;
    paint();
    if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(follow);
    else requestAnimationFrame(follow);
  }
  video.onloadedmetadata = video.onloadeddata = video.oncanplay = () => { kick(); paint(); };
  video.onseeked = video.ontimeupdate = video.onplaying = video.onplay = video.onpause = paint;
  video.onerror = () => { clock.textContent = "Unable to play"; };
  root.querySelectorAll("#study-rates button").forEach(button => {
    button.onclick = () => {
      video.playbackRate = Number(button.dataset.rate);
      root.querySelectorAll("#study-rates button").forEach(other => other.classList.toggle("on", other === button));
      kick();
    };
  });
  video.src = model.src;
  video.load();
  kick();
  paint();
  if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(follow);
  else requestAnimationFrame(follow);
};

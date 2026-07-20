const stages = [
  {
    id: "main",
    stage: "Main Stage",
    now: { act: "The Night Owls", time: "20:45 – 21:30" },
    sets: [
      { act: "DJ Pulse", time: "19:00" },
      { act: "The Night Owls", time: "20:45" },
      { act: "Sunset Collective", time: "22:15" },
    ],
  },
  {
    id: "forest",
    stage: "Forest Tent",
    now: { act: "Acoustic Bloom", time: "20:30 – 21:15" },
    sets: [
      { act: "River Strings", time: "18:30" },
      { act: "Acoustic Bloom", time: "20:30" },
      { act: "Quiet Fire", time: "21:45" },
    ],
  },
  {
    id: "bass",
    stage: "Bass Yard",
    now: { act: "Subline", time: "21:00 – 22:00" },
    sets: [
      { act: "Low Frequency", time: "19:30" },
      { act: "Subline", time: "21:00" },
      { act: "Warehouse Kids", time: "22:30" },
    ],
  },
  {
    id: "food",
    stage: "Food Court",
    now: { act: "Street Tacos", time: "Open until 23:00" },
    sets: [
      { act: "Ramen Lab", time: "12:00 – 22:00" },
      { act: "Street Tacos", time: "12:00 – 23:00" },
      { act: "Coffee Cart", time: "08:00 – 02:00" },
    ],
  },
];

const scheduleEl = document.getElementById("schedule");
const sheet = document.getElementById("sheet");
const backdrop = document.getElementById("backdrop");
const sheetTitle = document.getElementById("sheet-title");
const sheetMeta = document.getElementById("sheet-meta");
const setList = document.getElementById("set-list");
const closeBtn = document.getElementById("close-sheet");

function openSheet(stage) {
  sheetTitle.textContent = stage.stage;
  sheetMeta.textContent = `Now: ${stage.now.act} · ${stage.now.time}`;
  setList.innerHTML = stage.sets
    .map(
      (s) =>
        `<li><span>${s.act}</span><span class="set-time">${s.time}</span></li>`,
    )
    .join("");
  sheet.classList.remove("hidden");
  backdrop.classList.remove("hidden");
  closeBtn.focus();
}

function closeSheet() {
  sheet.classList.add("hidden");
  backdrop.classList.add("hidden");
}

stages.forEach((stage, i) => {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "card" + (i === 0 ? " card-now" : "");
  btn.innerHTML = `
    ${i === 0 ? '<span class="card-label">On now</span>' : ""}
    <span class="card-stage">${stage.stage}</span>
    <span class="card-act">${stage.now.act}</span>
    <span class="card-time">${stage.now.time}</span>
  `;
  btn.addEventListener("click", () => openSheet(stage));
  scheduleEl.appendChild(btn);
});

closeBtn.addEventListener("click", closeSheet);
backdrop.addEventListener("click", closeSheet);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !sheet.classList.contains("hidden")) closeSheet();
});

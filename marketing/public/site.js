const estimate = document.querySelector("#estimate");
function showDecisions() {
  const choices = new FormData(estimate);
  let total = 0;
  const lines = [];
  for (const [name, label] of [
    ["brakes", "Front brake pads"],
    ["belt", "Drive belt"],
  ]) {
    const amount = choices.get(name);
    total += Number(amount);
    const state =
      amount === null ? "waiting" : amount === "0" ? "declined" : "approved";
    lines.push(label + " — " + state);
  }
  lines.push("Approved total $" + total);
  estimate.querySelector("output").textContent = lines.join("\n");
}
estimate.addEventListener("change", showDecisions);
estimate.addEventListener("reset", () => requestAnimationFrame(showDecisions));
window.addEventListener("pageshow", showDecisions);

const screenLink = document.querySelector(".screen");
const screenshot = screenLink.querySelector("img");
for (const panel of document.querySelectorAll(".views details")) {
  panel.addEventListener("toggle", () => {
    if (!panel.open) return;
    screenshot.src = screenLink.href = panel.dataset.image;
    screenshot.alt = panel.dataset.alt;
  });
}

const player = document.querySelector("dialog");
const video = player.querySelector("video");
document.querySelectorAll("[data-video]").forEach((link) => {
  link.addEventListener("click", (event) => {
    if (!player.showModal || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    event.preventDefault();
    video.querySelector("track").src = link.dataset.video + ".vtt";
    video.src = link.href;
    player.showModal();
    video.play().catch(() => {
      /* Native controls allow manual playback. */
    });
  });
});
player.querySelector("button").onclick = () => player.close();
player.addEventListener("close", () => {
  video.pause();
  video.removeAttribute("src");
  video.load();
});

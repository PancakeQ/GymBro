import barbellRegular from "@phosphor-icons/core/assets/bold/barbell-bold.svg?raw";
import barbellFill from "@phosphor-icons/core/assets/fill/barbell-fill.svg?raw";
import bodyRegular from "@phosphor-icons/core/assets/bold/person-arms-spread-bold.svg?raw";
import bodyFill from "@phosphor-icons/core/assets/fill/person-arms-spread-fill.svg?raw";
import recordsRegular from "@phosphor-icons/core/assets/bold/chart-bar-bold.svg?raw";
import recordsFill from "@phosphor-icons/core/assets/fill/chart-bar-fill.svg?raw";
import nutritionRegular from "@phosphor-icons/core/assets/bold/bowl-food-bold.svg?raw";
import nutritionFill from "@phosphor-icons/core/assets/fill/bowl-food-fill.svg?raw";

import gearSix from "@phosphor-icons/core/assets/bold/gear-six-bold.svg?raw";
import playFill from "@phosphor-icons/core/assets/fill/play-fill.svg?raw";
import pauseFill from "@phosphor-icons/core/assets/fill/pause-fill.svg?raw";
import timerIcon from "@phosphor-icons/core/assets/bold/timer-bold.svg?raw";
import plusBold from "@phosphor-icons/core/assets/bold/plus-bold.svg?raw";
import minusBold from "@phosphor-icons/core/assets/bold/minus-bold.svg?raw";
import checkBold from "@phosphor-icons/core/assets/bold/check-bold.svg?raw";
import checkCircleFill from "@phosphor-icons/core/assets/fill/check-circle-fill.svg?raw";
import caretDownBold from "@phosphor-icons/core/assets/bold/caret-down-bold.svg?raw";
import caretLeftBold from "@phosphor-icons/core/assets/bold/caret-left-bold.svg?raw";
import searchIcon from "@phosphor-icons/core/assets/bold/magnifying-glass-bold.svg?raw";
import moreDots from "@phosphor-icons/core/assets/bold/dots-three-bold.svg?raw";
import dragDots from "@phosphor-icons/core/assets/bold/dots-six-vertical-bold.svg?raw";
import lockFill from "@phosphor-icons/core/assets/fill/lock-simple-fill.svg?raw";
import swapIcon from "@phosphor-icons/core/assets/bold/arrows-left-right-bold.svg?raw";
import editIcon from "@phosphor-icons/core/assets/bold/pencil-simple-bold.svg?raw";
import trashIcon from "@phosphor-icons/core/assets/bold/trash-bold.svg?raw";
import starRegular from "@phosphor-icons/core/assets/bold/star-bold.svg?raw";
import starFill from "@phosphor-icons/core/assets/fill/star-fill.svg?raw";
import downloadIcon from "@phosphor-icons/core/assets/bold/download-simple-bold.svg?raw";
import uploadIcon from "@phosphor-icons/core/assets/bold/upload-simple-bold.svg?raw";
import warningFill from "@phosphor-icons/core/assets/fill/warning-circle-fill.svg?raw";
import skipFill from "@phosphor-icons/core/assets/fill/skip-forward-fill.svg?raw";
import closeBold from "@phosphor-icons/core/assets/bold/x-bold.svg?raw";
import trophyFill from "@phosphor-icons/core/assets/fill/trophy-fill.svg?raw";
import resetBold from "@phosphor-icons/core/assets/bold/arrow-counter-clockwise-bold.svg?raw";

const ICONS = {
  "nav-today": barbellRegular,
  "nav-today-fill": barbellFill,
  "nav-body": bodyRegular,
  "nav-body-fill": bodyFill,
  "nav-records": recordsRegular,
  "nav-records-fill": recordsFill,
  "nav-nutrition": nutritionRegular,
  "nav-nutrition-fill": nutritionFill,
  settings: gearSix,
  play: playFill,
  pause: pauseFill,
  timer: timerIcon,
  plus: plusBold,
  minus: minusBold,
  check: checkBold,
  "check-circle": checkCircleFill,
  "chevron-down": caretDownBold,
  "chevron-left": caretLeftBold,
  search: searchIcon,
  more: moreDots,
  drag: dragDots,
  lock: lockFill,
  swap: swapIcon,
  edit: editIcon,
  trash: trashIcon,
  star: starRegular,
  "star-fill": starFill,
  download: downloadIcon,
  upload: uploadIcon,
  warning: warningFill,
  skip: skipFill,
  close: closeBold,
  trophy: trophyFill,
  reset: resetBold
};

export function iconHtml(name, className = "w-5 h-5") {
  const raw = ICONS[name];
  if (!raw) return "";
  return raw.replace(
    "<svg",
    `<svg class="${className} shrink-0" aria-hidden="true"`
  );
}

export function hydrateStaticIcons(root = document) {
  root.querySelectorAll("[data-icon]").forEach((el) => {
    const name = el.getAttribute("data-icon");
    const cls = el.getAttribute("data-icon-class") || "w-5 h-5";
    const id = el.getAttribute("id");
    const html = iconHtml(name, cls);
    if (!html) return;
    const tpl = document.createElement("template");
    tpl.innerHTML = html.trim();
    const svg = tpl.content.firstElementChild;
    if (svg && id) svg.setAttribute("id", id);
    if (svg) el.replaceWith(svg);
  });
}

export function setBottomNavIcons(activeTab) {
  document.querySelectorAll(".mob-tab-btn").forEach((btn) => {
    const tab = btn.dataset.mobTab;
    const slot = btn.querySelector(".mob-tab-icon");
    if (!tab || !slot) return;
    const iconName = tab === activeTab ? `nav-${tab}-fill` : `nav-${tab}`;
    slot.innerHTML = iconHtml(iconName, "w-[22px] h-[22px]");
  });
}

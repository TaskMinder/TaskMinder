import { init as initGlobal, getSite, isValidSite, renderAll, unsavedChanges, highlightUnavailable, isStandalone } from "../../global/global.js";
import { init as initBottombar } from "../bottombar/bottombar.js";
import { init as initNavbar } from "../navbar/navbar.js";

async function init(): Promise<void> {
  let s = getSite();
  
  if (! isValidSite(s)) {
    s = "404";
  }

  $("title").text(titleMap[s as keyof typeof titleMap] + " · TaskMinder");

  if ($(`link[data-site="${s}"]`).length === 0) {
    $("head").append(`<link rel="stylesheet" href="/pages/${s}/${s}.css" data-site="${s}">`);
  }
  
  const mod = await import(`../../pages/${s}/${s}.js`);
  await new Promise(res => {
    $(res);
  });
  if (mod.init) {
    await mod.init();
  }
  await initBottombar();
  await initNavbar();
  await renderAll();
  $("#app-scroll").scrollTop(0);

  setTimeout(() => {
    const hash = globalThis.location.hash;
    if (hash) {
      internalPopstateEvent = true;
      document.location.href = hash;
    }
  }, 250);
}

function startLoadingBar(): NodeJS.Timeout {
  loadingBarProgress = 10;
  $("#loading-bar").show();
  const interval = setInterval(() => {
    $("#loading-bar").css("width", loadingBarProgress + "%");
    loadingBarProgress = 90 - (90 - loadingBarProgress) * 0.9;
  }, 300);
  return interval;
}

function finishLoadingBar(interval: NodeJS.Timeout): void {
  $("#loading-bar").css("width", "100%");
  clearInterval(interval);
  setTimeout(() => {
    $("#loading-bar").hide().css("width", "0");
  }, 300);
}

async function confirmUnsavedChanges(): Promise<boolean> {
  return new Promise(res => {
    $("#unsaved-changes-leave").off("click").on("click", () => {
      res(true);
    });

    $("#unsaved-changes-stay").off("click").on("click", () => {
      res(false);
    });

    $("#unsaved-changes-modal").modal("show");
  });
}

async function fetchSite(url: string): Promise<Response> {
  const res = await fetch(url);
  if (res.status === 503) {
    throw new Error("Unavailable");
  }
  return res;
}

function getLoadedUrl(res: Response, url: string): string {
  return res.redirected ? res.url : url.split("#")[0];
}

export async function replaceSitePJAX(url: string, pushHistory?: boolean): Promise<void> {
  if (await unsavedChanges()) {
    const leave = await confirmUnsavedChanges();
    unsavedChanges(false);
    if (! leave) return;
  }

  const interval = startLoadingBar();
  const hash = (new URL(url, globalThis.location.origin)).hash;

  try {
    let app;
    let resUrl;
    let toasts;

    try {
      const res = await fetchSite(url);

      // needs a full load: bootstrap can be from before the login or ban
      if (new URL(res.url).pathname === "/banned") {
        document.location.href = res.url;
        return;
      }

      const doc = await res.text();
      app = $(doc).find("#app").html();
      toasts = $(doc).filter(".toast-container").children();
      resUrl = getLoadedUrl(res, url);
    }
    catch {
      clearInterval(interval);
      highlightUnavailable();
      return;
    }

    if (pushHistory ?? true) {
      if (isStandalone) {
        // Simulate app in pwa because now the user can swipe from the complete side
        // to navigate with the bottombar (instead of history navigation)
        globalThis.history.replaceState({}, "", resUrl + hash);
      }
      else {
        globalThis.history.pushState({}, "", resUrl + hash);
      }
      $(globalThis).trigger("pushstate");
    }

    $("#app-prepend").empty().append(app);
    if (toasts) {
      toasts.each(function () {
        if (! $("#" + $(this).attr("id")).length && ! $.contains($(".toast-container")[0], this)) {
          $(".toast-container").append($(this));
        }
      });
    }
    $("#app").off();
    await init();
    $("#app").empty().append($("#app-prepend").children());

    finishLoadingBar(interval);
  }
  catch (err) {
    console.warn("Error loading site with PJAX: ", err);
    finishLoadingBar(interval);
  }
}

const titleMap = {
  404: "Nicht gefunden",
  about: "Über",
  banned: "Account gesperrt",
  contact: "Kontakt",
  events: "Ereignisse",
  homework: "Hausaufgaben",
  join: "Beitreten",
  main: "Übersicht",
  settings: "Einstellungen",
  uploads: "Dateien"
};

let loadingBarProgress = 0;
let internalPopstateEvent = false;

await initGlobal();
init();
$("body").prepend("<div id='app-prepend' class='d-none'>");

$(document).on("click", "a[data-pjax]", async function (e) {
  e.preventDefault();
  replaceSitePJAX($(this).attr("href") ?? location.href);
});

globalThis.addEventListener("popstate", async () => {
  if (!internalPopstateEvent) {
    replaceSitePJAX(location.href, false);
  }
  internalPopstateEvent = true;
});

globalThis.addEventListener("beforeunload", async ev => {
  if (await unsavedChanges()) {
    ev.preventDefault();
  }
});

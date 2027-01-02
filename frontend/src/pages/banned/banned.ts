import { monthNames, onlyThisSite, user } from "../../global/global.js";

export function init(): Promise<void> {
  $("#banned-account-username").text(user.username);
  const bannedAt = new Date(user.ban?.bannedAt ?? 0);
  $("#banned-at").text(`${bannedAt.getDate()}. ${monthNames[bannedAt.getMonth()]} ${bannedAt.getFullYear()}`);
  $("#ban-basis").text(user.ban?.basis ? {
    terms: "Verstoß gegen TaskMinders Nutzungsbedingungen",
    illegal: "Verstoß gegen geltendes Recht"
  }[user.ban?.basis] : "");
  $("#ban-reason").text(user.ban?.reason ?? "");

  return Promise.resolve();
}

user.on("change", onlyThisSite(() => {
  if (!user.loggedIn) document.location.replace("/join");
}));

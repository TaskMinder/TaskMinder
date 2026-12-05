import { bootstrap, onlyThisSite, user } from "../../global/global.js";

// placeholder: buttons for logout and account deletion are still missing
export async function init(): Promise<void> {
  $("#ban-statement").text(bootstrap.getCurrent()?.ban?.statement ?? "");
}

// the next person on a shared device must not see the statement, also not with the back button
user.on("change", onlyThisSite(() => {
  if (!user.loggedIn) document.location.replace("/join");
}));

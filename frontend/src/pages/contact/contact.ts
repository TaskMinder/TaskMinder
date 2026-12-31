import {
  ajax,
  DAILY_LIMIT_TEXT,
  getInputValue,
  makeButtonShowCheck,
  REPORT_EMAIL_LIMIT_TEXT,
  REPORT_TARGET_GONE_TEXT,
  showButtonLoading,
  user
} from "../../global/global.js";
import { AjaxError } from "../../global/types.js";

// Same regex as zod (https://zod.dev/api?id=emails#emails)
const emailRegex = /^(?!\.)(?!.*\.\.)([a-z0-9_'+\-.]*)[a-z0-9_+-]@([a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$/i;

function isEmpty(selector: string): boolean {
  return getInputValue($(selector)).trim() === "";
}

function updateSubmitButtons(): void {
  const emailInvalid = $("#attach-email-check").prop("checked") && !emailRegex.test(getInputValue($("#attach-email")));
  $("#attach-email").toggleClass("is-invalid", emailInvalid);

  const descriptionMissing = urlParams.get("targetType") === "class" && isEmpty("#report-description");
  $("#report-submit").prop("disabled", emailInvalid || descriptionMissing);
  $("#bug-submit").prop("disabled", emailInvalid || isEmpty("#bug-title") || isEmpty("#bug-description"));
  $("#feedback-submit").prop("disabled", emailInvalid || isEmpty("#feedback-title") || isEmpty("#feedback-description"));
}

async function submitForm(button: JQuery<HTMLElement>, url: string, body: Record<string, unknown>): Promise<void> {
  try {
    const ajaxPromise = ajax("POST", url, {
      body: {
        ...body,
        ...($("#attach-email-check").prop("checked") ? { contactEmail: $("#attach-email").val() } : {})
      },
      expectedErrors: [
        { status: 404, responseText: REPORT_TARGET_GONE_TEXT },
        { status: 429, responseText: REPORT_EMAIL_LIMIT_TEXT },
        { status: 429, responseText: DAILY_LIMIT_TEXT }
      ],
      queueable: true
    });

    await showButtonLoading(button, ajaxPromise);

    const res = await ajaxPromise;
    if (res.status === 200) $("#already-reported-toast").toast("show");
    else if (res.ok) makeButtonShowCheck(button, 1000);
  }
  catch (e) {
    const { responseText } = e as AjaxError;
    if (responseText === REPORT_EMAIL_LIMIT_TEXT) $("#error-rate-limit-toast").toast("show");
    else if (responseText === DAILY_LIMIT_TEXT) $("#error-daily-limit-toast").toast("show");
    else if (responseText === REPORT_TARGET_GONE_TEXT) $("#error-report-target-gone-toast").toast("show");
  }
}

export function init(): Promise<void> {
  $(".contact-form, #attach-email-wrapper").hide();

  $("#contact-concern .btn-check").prop("checked", false).on("click", () => {
    $(".contact-form").hide();
  });

  $("#contact-concern-report").on("click", () => {
    $("#report-form").show();
    $("#attach-email-wrapper").toggle((user.classJoined ?? false) && urlParams.has("targetType") && urlParams.has("targetId"));
  });

  $("#contact-concern-bug").on("click", () => {
    $("#bug-form, #attach-email-wrapper").show();
  });

  $("#contact-concern-feedback").on("click", () => {
    $("#feedback-form, #attach-email-wrapper").show();
  });

  urlParams = new URLSearchParams(globalThis.location.search);

  if (user.classJoined && urlParams.get("concern") === "report") {
    $("#contact-concern-report").trigger("click");
  }
  else if (urlParams.get("concern") === "bug") {
    $("#contact-concern-bug").trigger("click");
  }
  else if (urlParams.get("concern") === "feedback") {
    $("#contact-concern-feedback").trigger("click");
  }

  if (user.classJoined && urlParams.has("targetType") && urlParams.has("targetId")) {
    $("#report-no-target").hide();

    if (urlParams.get("targetType") === "class") {
      $('label[for="report-description"] span').hide();
    }
  }
  else {
    $("#report-form-body").hide();
  }

  if (! user.classJoined) {
    $("#contact-concern-report, #contact-concern-report + label").remove();
  }

  $("#report-category").val("other");
  $("#report-description, .bug-input, .feedback-input").val("").on("input", updateSubmitButtons);

  $("#attach-email-check").prop("checked", false).on("change", updateSubmitButtons);
  $("#attach-email").val("").on("change", function () {
    if (getInputValue($(this)) !== "") $("#attach-email-check").prop("checked", true);
    updateSubmitButtons();
  });
  updateSubmitButtons();

  $("#report-submit").on("click", function () {
    submitForm($(this), "/api/reports", {
      targetType: urlParams.get("targetType"),
      targetId: Number.parseInt(urlParams.get("targetId") ?? ""),
      category: $("#report-category").val(),
      description: $("#report-description").val()
    });
  });

  $("#bug-submit").on("click", function () {
    submitForm($(this), "/api/feedback", {
      type: "bug",
      title: $("#bug-title").val(),
      description: $("#bug-description").val()
    });
  });

  $("#feedback-submit").on("click", function () {
    submitForm($(this), "/api/feedback", {
      type: "feedback",
      title: $("#feedback-title").val(),
      description: $("#feedback-description").val()
    });
  });

  return Promise.resolve();
}

let urlParams: URLSearchParams;

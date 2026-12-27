import { ajax, getInputValue, makeButtonShowCheck, showButtonLoading, user } from "../../global/global.js";
import { AjaxError } from "../../global/types.js";

// Same regex as zod (https://zod.dev/api?id=emails#emails)
const emailRegex = /^(?!\.)(?!.*\.\.)([a-z0-9_'+\-\.]*)[a-z0-9_+-]@([a-z0-9][a-z0-9\-]*\.)+[a-z]{2,}$/i

export function init(): Promise<void> {
  $(".contact-form, #attach-email-wrapper").hide();

  $("#contact-concern .btn-check").prop("checked", false).on("click", () => {
    $(".contact-form").hide();
  })

  $("#contact-concern-report").on("click", () => {
    $("#report-form").show();
    $("#attach-email-wrapper").toggle((user.classJoined ?? false) && urlParams.has("targetType") && urlParams.has("targetId"));
  })

  $("#contact-concern-bug").on("click", () => {
    $("#bug-form, #attach-email-wrapper").show();
  });

  $("#contact-concern-feedback").on("click", () => {
    $("#feedback-form, #attach-email-wrapper").show()
  });

  urlParams = new URLSearchParams(globalThis.location.search);

  if (user.classJoined && urlParams.get("concern") === "report") {
    $("#contact-concern-report").trigger("click")
  }
  else if (urlParams.get("concern") === "bug") {
    $("#contact-concern-bug").trigger("click")
  }
  else if (urlParams.get("concern") === "feedback") {
    $("#contact-concern-feedback").trigger("click")
  }

  if (user.classJoined && urlParams.has("targetType") && urlParams.has("targetId")) {
    $("#report-no-target").hide()

    if (urlParams.get("targetType") === "class") {
      $("#report-submit").prop("disabled", true)
      $('label[for="report-description"] span').hide()
      
      $("#report-description").on("input", function () {
        $("#report-submit").prop("disabled", getInputValue($(this)).trim() === "")
      })
    }
  }
  else {
    $("#report-form-body").hide()
  }

  if (! user.classJoined) {
    $("#contact-concern-report, #contact-concern-report + label").remove()
  }

  $("#report-description").val("")
  $("#report-category").val("other")

  $(".bug-input").on("input", () => {
    $("#bug-submit").prop("disabled", (
      getInputValue($("#bug-title"), "").trim() === ""
      || getInputValue($("#bug-description"), "").trim() === ""
    ))
  }).val("").trigger("input")

  $(".feedback-input").on("input", () => {
    $("#feedback-submit").prop("disabled", (
      getInputValue($("#feedback-title"), "").trim() === ""
      || getInputValue($("#feedback-description"), "").trim() === ""
    ))
  }).val("").trigger("input");

  function checkEmail() {
    const valid = (! $("#attach-email-check").prop("checked")) || emailRegex.test(getInputValue($("#attach-email")))
    $("#attach-email").toggleClass("is-invalid", !valid)
    $(".submit-button").prop("disabled", !valid)
  }

  $("#attach-email-check").prop("checked", false).on("change", checkEmail)
  $("#attach-email").val("").on("change", function () {
    if (getInputValue($(this)) !== "") $("#attach-email-check").prop("checked", true)
    checkEmail()
  })

  $("#report-submit").on("click", async () => {
    const reportData = {
      targetType: urlParams.get("targetType"),
      targetId: Number.parseInt(urlParams.get("targetId") ?? ""),
      category: $("#report-category").val(),
      description: $("#report-description").val(),
      ...($("#attach-email-check").prop("checked") ? { contactEmail: $("#attach-email").val() } : {})
    }

    try {
      const ajaxPromise = ajax("POST", "/api/reports", {
        body: reportData,
        expectedErrors: [
          { status: 429, responseText: "Too many reports with this email address today. Send it without email address or try again tomorrow" },
        ],
        queueable: true
      });

      await showButtonLoading($("#report-submit"), ajaxPromise);
      
      makeButtonShowCheck($("#report-submit"), 1000);
    }
    catch (e) {
      const err = e as AjaxError;
      if (err.status === 429) {
        $("#error-rate-limit-toast").toast("show")
      }
    }
  })

  $("#bug-submit").on("click", async () => {
    const bugData = {
      type: "bug",
      title: $("#bug-title").val(),
      description: $("#bug-description").val(),
      ...($("#attach-email-check").prop("checked") ? { contactEmail: $("#attach-email").val() } : {})
    }

    const ajaxPromise = ajax("POST", "/api/feedback", {
      body: bugData,
      queueable: true
    });

    await showButtonLoading($("#bug-submit"), ajaxPromise);
    
    makeButtonShowCheck($("#bug-submit"), 1000);
  })

  $("#feedback-submit").on("click", async () => {
    const feedbackData = {
      type: "feedback",
      title: $("#feedback-title").val(),
      description: $("#feedback-description").val(),
      ...($("#attach-email-check").prop("checked") ? { contactEmail: $("#attach-email").val() } : {})
    }

    const ajaxPromise = ajax("POST", "/api/feedback", {
      body: feedbackData,
      queueable: true
    });

    await showButtonLoading($("#feedback-submit"), ajaxPromise);
    
    makeButtonShowCheck($("#feedback-submit"), 1000);
  })
  
  return Promise.resolve();
}

let urlParams: URLSearchParams;

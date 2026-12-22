import { ajax, getInputValue, makeButtonShowCheck, showButtonLoading, user } from "../../global/global.js";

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
  }
  else {
    $("#report-form-body").hide()
  }

  if (! user.classJoined) {
    $("#contact-concern-report, #contact-concern-report + label").remove()
  }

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

  $("#report-submit").on("click", async () => {
    const reportData = {
      targetType: urlParams.get("targetType"),
      targetId: Number.parseInt(urlParams.get("targetId") ?? ""),
      category: $("#report-category").val(),
      description: $("#report-description").val(),
      ...($("#attach-email-check").prop("checked") ? { contactEmail: $("#attach-email").val() } : {})
    }

    const ajaxPromise = ajax("POST", "/api/reports", {
      body: reportData,
      queueable: true
    });

    await showButtonLoading($("#report-submit"), ajaxPromise);
    
    makeButtonShowCheck($("#report-submit"), 1000);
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

  $("#feature-submit").on("click", async () => {
    const featureData = {
      type: "feature",
      title: $("#feature-title").val(),
      description: $("#feature-description").val(),
      ...($("#attach-email-check").prop("checked") ? { contactEmail: $("#attach-email").val() } : {})
    }

    const ajaxPromise = ajax("POST", "/api/feedback", {
      body: featureData,
      queueable: true
    });

    await showButtonLoading($("#feature-submit"), ajaxPromise);
    
    makeButtonShowCheck($("#feature-submit"), 1000);
  })
  
  return Promise.resolve();
}

let urlParams: URLSearchParams;

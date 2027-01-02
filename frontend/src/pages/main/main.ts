import {
  isSameDay,
  eventData,
  joinedTeamsData,
  createDataAccessor,
  homeworkData,
  subjectData,
  getHomeworkCheckStatus,
  getDisplayDate,
  substitutionsData,
  classSubstitutionsData,
  dateToMs,
  homeworkCheckedData,
  msToTime,
  escapeHTML,
  loadTimetableData,
  getTimeLeftString,
  lessonData,
  teamsData,
  eventTypeData,
  onlyThisSite,
  ajax,
  weekDaysSo,
  weekDaysMo,
  toCommaAndAnd,
  user,
  RelativeDirection,
  monthNames
} from "../../global/global.js";
import { HomeworkData, MonthDates, TimetableData } from "../../global/types";
import { richTextToHtml } from "../../snippets/richTextarea/richTextarea.js";

async function getCalendarDayHtml(date: Date, week: number, multiEventPositions: (number | null)[]): Promise<string> {
  async function applyEvents(): Promise<void> {
    for (const event of await eventData()) {
      function handleMultiDayEvent(endDate: string): void {
        // If the eventId is not in the list, add it in the next position (event if it isn't during this date)
        if (!multiEventPositions.includes(event.eventId)) {
          if (multiEventPositions.includes(null)) {
            multiEventPositions.splice(multiEventPositions.indexOf(null), 1, event.eventId);
          }
          else {
            multiEventPositions.push(event.eventId);
          }
        }

        const index = multiEventPositions.indexOf(event.eventId);

        if (isSameDay(event.startDate, date)) {
          if (isSameDay(endDate, date)) {
            multiDayEventsArr[index] =
              `<div class="event event-single" data-variant="event-${event.eventTypeId}"></div>`;
          }
          else {
            multiDayEventsArr[index] =
              `<div class="event event-start" data-variant="event-${event.eventTypeId}"></div>`;
          }
        }
        else if (isSameDay(endDate, date)) {
          multiDayEventsArr[index] =
            `<div class="event event-end" data-variant="event-${event.eventTypeId}"></div>`;
        }
        else if (Number.parseInt(event.startDate) < date.getTime() && Number.parseInt(endDate) > date.getTime()) {
          multiDayEventsArr[index] =
            `<div class="event event-middle" data-variant="event-${event.eventTypeId}"></div>`;
        }

        // Remove the event from the list
        else if (index === multiEventPositions.length - 1) {
          multiEventPositions.pop();
        }
        else {
          multiEventPositions[index] = null;
        }
      }
      if (!(await joinedTeamsData()).includes(event.teamId) && event.teamId !== -1) {
        continue;
      }
  
      if (event.endDate === null) {
        if (isSameDay(event.startDate, date)) {
          singleDayEvents += `<div class="col"><div class="event" data-variant="event-${event.eventTypeId}"></div></div>`;
        }
      }
      else {
        handleMultiDayEvent(event.endDate);
      }
    }

    // Multi day events
    for (const event of multiDayEventsArr) {
      if (event) {
        multiDayEvents += event;
      }
      else {
        multiDayEvents += '<div class="event"></div>';
      }
    }
  }

  // Any special classes of the day
  let specialClasses = "";
  // If the day is today, add the days-overview-today class
  if (isSameDay(date, new Date())) {
    specialClasses = "days-overview-today fw-bold ";
  }
  // If the day is selected, add the days-overview-selected class
  if (isSameDay(date, selectedDate)) {
    specialClasses += "days-overview-selected ";
    if (!selectedNewDay || !animations) {
      specialClasses += "days-overview-selected-no-animation ";
    }
  }
  if ([0, 6].includes(date.getDay())) {
    specialClasses += "text-body-tertiary ";
  }
  if (calendarMode === "month" && date.getMonth() !== selectedDate.getMonth()) {
    specialClasses += "days-overview-other-month ";
  }

  // Single day events
  let singleDayEvents = "";
  let multiDayEvents = "";
  const multiDayEventsArr: string[] = [];

  await applyEvents();

  const weekday = weekDaysSo[date.getDay()];

  // Append the days (All days will be added into an .calendar element)
  return `
  <button class="days-overview-day ${specialClasses} cursor-pointer" data-week="${week}" data-day="${date.getDay()}"">
    <span class="weekday">${calendarMode === "week" ? weekday : ""}</span>
    <span class="date">${date.getDate()}</span>
    <div class="events ${calendarMode}">
      <div class="multi-events">
        ${multiDayEvents}
      </div>
      <div class="single-events row row-cols-3">
        ${singleDayEvents}
      </div>
    </div>
  </button>`;
}

async function getNewCalendarContent(): Promise<string> {
  // Get the list of all dates in this week
  await monthDates.reload();
  // Save the vertical positions of the multi events (in case two events intersect)
  let multiEventPositions: (number | null)[] = [];

  let newCalendarWeekContent = "";

  if (calendarMode === "week") {
    newCalendarWeekContent += '<div class="d-flex position-relative">';
    const weekDates = (await monthDates())[2];
    
    for (let i = 0; i < 7; i++) {
      newCalendarWeekContent += await getCalendarDayHtml(weekDates[i], 2, multiEventPositions);
    }
    newCalendarWeekContent += "</div>";
    return newCalendarWeekContent;
  }
  else {
    newCalendarWeekContent += '<div class="d-flex weekdays">';
    newCalendarWeekContent += weekDaysMo.map(e => `<div>${e}</div>`).join("");
    newCalendarWeekContent += "</div>";
    for (const week in await monthDates()) {
      const weekDates = (await monthDates())[week];
      newCalendarWeekContent += '<div class="d-flex position-relative mb-4">';
      multiEventPositions = [];
      for (let i = 0; i < 7; i++) {
        newCalendarWeekContent += await getCalendarDayHtml(weekDates[i], Number.parseInt(week), multiEventPositions);
      }
      newCalendarWeekContent += "</div>";
    }
    return newCalendarWeekContent;
  }
}

async function updateCalendarContent(targetCalendar: "#calendar-old" | "#calendar-new"): Promise<void> {
  const content = await getNewCalendarContent();
  $(targetCalendar).html(content);
}

async function loadMonthDates(): Promise<void> {
  // monthDates will be a nested list of all the dates in the currently selected week +- 2 weeks
  const monthDatesData: MonthDates = [];

  let selectedDateWeekDay = selectedDate.getDay();
  selectedDateWeekDay = selectedDateWeekDay === 0 ? 7 : selectedDateWeekDay;

  const firstMonday = new Date(selectedDate);
  firstMonday.setDate(firstMonday.getDate() - 14 - selectedDateWeekDay + 1);

  for (let week = 0; week < 5; week++) {
    monthDatesData[week] = [];
    for (let day = 0; day < 7; day++) {
      monthDatesData[week].push(new Date(firstMonday));
      firstMonday.setDate(firstMonday.getDate() + 1);
    }
  }

  monthDates.set(monthDatesData);
}

async function checkHomework(homeworkId: number): Promise<void> {
  justCheckedHomeworkId = homeworkId;
  // Save whether the user has checked or unchecked the homework
  const checkStatus = $(`.homework-check[data-id="${homeworkId}"]`).prop("checked");

  // Check whether the user is logged in
  if (user.loggedIn) {
    await ajax("PATCH", `/api/homework/${homeworkId}/check`, {
      body: { checkStatus: checkStatus },
      queueable: true
    });
  }
  else {
    // The user is not logged in

    // Get the already saved data
    let dataString = localStorage.getItem("homeworkCheckedData");
    let data = [];

    if (dataString !== null) {
      data = JSON.parse(dataString);
    }

    if (checkStatus) {
      data.push(homeworkId);
    }
    else {
      data.splice(data.indexOf(homeworkId), 1);
    }

    dataString = JSON.stringify(data);

    localStorage.setItem("homeworkCheckedData", dataString);
    
    homeworkCheckedData.reload();
    renderHomeworkList();
  }
}

async function renderHomeworkList(): Promise<void> {
  async function insertHomework(homework: HomeworkData[number]): Promise<void> {
    function showCheckAnimation(): void {
      if (checked && justCheckedHomeworkId === homeworkId && animations) {
        justCheckedHomeworkId = -1;
        template.find(".homework-check-wrapper").append($("<div></div>".repeat(8)).each(
          function (id) {
            $(this).attr("data-id", id);
            setTimeout(() => {
              $(this).remove();
            }, 400);
          }
        ));
      }
    }
    
    const homeworkId = homework.homeworkId;

    // Get the information for the homework
    const subject = currentSubjectData.find(s => s.subjectId === homework.subjectId)?.subjectNameLong ?? "Sonstiges";
    const content = homework.content;
    const checked = await getHomeworkCheckStatus(homeworkId);

    // The template for a homework with checkbox and edit options
    const template = $(`
      <div class="mb-1 form-check">
        <div class="homework-check-wrapper form-check-input invisible">
          <input type="checkbox" class="form-check-input homework-check visible" id="homework-check-${homeworkId}"
            data-id="${homeworkId}" ${checked ? "checked" : ""}>
        </div>
        <label class="form-check-label" for="homework-check-${homeworkId}">
          <span class="fw-bold">${escapeHTML(subject)}</span>
        </label>
        <span class="homework-content"></span>
      </div>
    `);
    
    showCheckAnimation();

    // Add this homework to the list
    newContent.append(template);

    richTextToHtml(content, template.find(".homework-content"), {
      showMoreButton: true,
      parseLinks: true,
      displayBlockIfNewline: true,
      merge: true
    });
    addedElements = addedElements.add(template.find(".homework-content"));
  }

  const currentSubjectData = await subjectData();
  const currentJoinedTeams = await joinedTeamsData();

  const newContent = $("<div></div>");
  let addedElements: JQuery<HTMLElement> = $();

  const tomorrow = new Date(selectedDate);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const currentHomeworkData = (await homeworkData()).filter(h => currentJoinedTeams.includes(h.teamId) || h.teamId === -1);

  newContent.append("<hr class=\"border-2 text-primary mb-0 mt-2\"><div class=\"form-text text-primary opacity-75 mt-0\">Auf diesen Tag</div>");
  let foundToday = false;
  for (const homework of currentHomeworkData.filter(h => isSameDay(selectedDate, h.submissionDate))) {
    await insertHomework(homework);
    foundToday = true;
  }
  if (!foundToday) newContent.append("<div class=\"text-secondary\">Keine Hausaufgaben auf diesen Tag!</div>");

  newContent.append("<hr class=\"border-2 text-primary mb-0 mt-2\"><div class=\"form-text text-primary opacity-75 mt-0\">Auf den nächsten Tag</div>");
  let foundTomorrow = false;
  for (const homework of currentHomeworkData.filter(h => isSameDay(tomorrow, h.submissionDate))) {
    await insertHomework(homework);
    foundTomorrow = true;
  }
  if (!foundTomorrow) newContent.append("<div class=\"text-secondary\">Keine Hausaufgaben auf den nächsten Tag!</div>");

  $("#homework-list").empty().append(newContent.children());
};

async function renderEventList(): Promise<void> {
  // Clear the list
  $("#event-list").empty();

  for (const event of await eventData()) {
    async function filter(): Promise<boolean> {
      // Filter by team
      if (!(await joinedTeamsData()).includes(event.teamId) && event.teamId !== -1) {
        return true;
      }

      // Filter by start date
      if (selectedDate.getTime() < msStartDate && !isSameDay(selectedDate, msStartDate)) {
        return true;
      }

      // Filter by end date
      if (selectedDate.getTime() > msEndDate && !isSameDay(selectedDate, msEndDate)) {
        return true;
      }
      return false;
    }

    const msStartDate = Number.parseInt(event.startDate);
    const msEndDate = Number.parseInt(event.endDate ?? event.startDate);

    if (await filter()) continue;

    // Get the information for the event
    const eventTypeId = event.eventTypeId;
    const name = event.name;
    const description = event.description;
    const startDate = getDisplayDate(event.startDate, {relativeDirection: RelativeDirection.FUTURE});
    const lesson = event.lesson;
    const timeSpan = $("<span></span>");
    if (event.endDate !== null) {
      const endDate = getDisplayDate(event.endDate, {relativeDirection: RelativeDirection.FUTURE});
      if (isSameDay(event.startDate, event.endDate)) {
        timeSpan.append("<b>Ganztägig</b> ", startDate);
      }
      else {
        timeSpan.append(startDate, " - ", endDate);
      }
    }
    else if (lesson !== null && lesson !== "") {
      timeSpan.append(startDate, ` <b>(${escapeHTML(lesson)}. Stunde)</b>`);
    }
    else {
      timeSpan.append(startDate);
    }
    
    // The template for an event
    const template = $(`<div class="col py-2">
        <div class="card h-100" data-variant="event-${eventTypeId}">
          <div class="card-body p-2">
            <div class="d-flex flex-column">
              <span class="fw-bold" data-variant="event-${eventTypeId}">${escapeHTML(name)}</span>
              <span>${timeSpan.html()}</span>
              <span class="event-description"></span>
            </div>
          </div>
        </div>
      </div>`);

    // Add this event to the list
    $("#event-list").append(template);

    richTextToHtml(description ?? "", template.find(".event-description"), {
      showMoreButton: true,
      showMoreButtonChange: b => b.addClass("event-" + eventTypeId),
      parseLinks: true,
      merge: true
    });
  }

  // If no events match, add an explanation text
  if ($("#event-list").html() === "") {
    $("#event-list").html('<div class="text-secondary">Keine Ereignisse an diesem Tag.</div>');
  }
};

async function renderSubstitutionList(): Promise<void> {
  function getPlanId(): 1 | 2 | null {
    if (data === "No data") {
      return null;
    }

    if (isSameDay(selectedDate, dateToMs(data["plan1"].date) ?? 0)) {
      return 1;
    }
    else if (isSameDay(selectedDate, dateToMs(data["plan2"].date) ?? 0)) {
      return 2;
    }
    else {
      $("#substitutions-table").addClass("d-none");
      $("#substitutions-no-entry").addClass("d-none");
      $("#substitutions-no-data").removeClass("d-none");
      $("#substitutions-mode-wrapper").addClass("d-none");
      return null;
    }
  }
  const substitutionsMode = localStorage.getItem("substitutionsMode") ?? "class";

  const data = (await (substitutionsMode === "class" ?  classSubstitutionsData : substitutionsData)()).data;

  if (data === "No data") {
    $("#substitutions-container").addClass("d-none");
    return;
  }
  else {
    $("#substitutions-container").removeClass("d-none");
  }

  const updatedDate = new Date(dateToMs(data.updated.split(" ")[0]) ?? 0);
  const updatedWeekDay = weekDaysSo[updatedDate.getDay()];
  $("#substitutions-updated").text(updatedWeekDay + ", " + data.updated.split(" ")[1]);

  if (substitutionsMode === "none") {
    $("#substitutions-table").addClass("d-none");
    return;
  }

  const planId: 1 | 2 | null = getPlanId();
  if (planId === null) return;

  if (data[("plan" + planId) as "plan1" | "plan2"]["substitutions"].length === 0) {
    $("#substitutions-table").addClass("d-none");
    $("#substitutions-no-entry").removeClass("d-none");
    $("#substitutions-no-data").addClass("d-none");
    $("#substitutions-mode-wrapper").removeClass("d-none");
    return;
  }

  $("#substitutions-list").empty();

  if (substitutionsMode === "all") {
    $("#substitutions-table th:first()").removeClass("d-none");
  }
  else {
    $("#substitutions-table th:first()").addClass("d-none");
  }

  data[("plan" + planId) as "plan1" | "plan2"]["substitutions"].forEach(substitution => {
    const template = `
    <tr>
      ${substitutionsMode === "all" ? `<td>${substitution.class}</td>` : ""}
      <td>${escapeHTML(substitution.type)}</td>
      <td>${escapeHTML(substitution.lesson)}</td>
      <td>${escapeHTML(substitution.subject)}</td>
      <td>${escapeHTML(substitution.text)}</td>
      <td>${escapeHTML(substitution.teacher)}&nbsp;(${escapeHTML(substitution.teacherOld)})</td>
      <td>${escapeHTML(substitution.room)}</td>
    </tr>`;
    $("#substitutions-list").append(template);
  });

  $("tr:last td").addClass("border-bottom-0");

  $("td").each(function () {
    if ($(this).text() === "-") {
      $(this).addClass("text-center align-middle");
    }
  });

  $("#substitutions-table").removeClass("d-none");
  $("#substitutions-no-entry").addClass("d-none");
  $("#substitutions-no-data").addClass("d-none");
  $("#substitutions-mode-wrapper").removeClass("d-none");
};

function updateSubstitutionsMode(): void {
  if ($("#substitutions-mode-class").prop("checked")) {
    localStorage.setItem("substitutionsMode", "class");
  }
  else if ($("#substitutions-mode-all").prop("checked")) {
    localStorage.setItem("substitutionsMode", "all");
  }
  else {
    localStorage.setItem("substitutionsMode", "none");
  }

  renderSubstitutionList();
}

async function renderTimetable(): Promise<void> {
  $("#timetable-less").empty();
  $("#timetable-more").empty();

  if ([0, 6].includes(selectedDate.getDay())) {
    $("#timetable-less").addClass("d-none");
    $("#timetable-more").addClass("d-none");
    $("#timetable-mode-wrapper").addClass("d-none");
    updateTimetableFeedback();
    return;
  }

  $("#timetable-less").removeClass("d-none");
  $("#timetable-more").removeClass("d-none");
  $("#timetable-mode-wrapper").removeClass("d-none");
  updateShownTimetable();

  const timetableData = await loadTimetableData(selectedDate);

  for (const multiLesson of timetableData) {
    const isBreak = multiLesson.lessons.every(l => l.subjectId === -1 && (l.substitution === undefined || l.substitution.type === "Entfall"));
    const isNormalBreak = isBreak && multiLesson.events === undefined;

    const templateModeLess = `
      <div class="card ${isNormalBreak ? "flex-grow-0 border-dashed" : "flex-grow-1"}">
        <div class="card-body d-flex align-items-center justify-content-center flex-column ${isNormalBreak ? "pt-1 py-1" : "pt-4"}"">
          <div class="d-flex align-items-center flex-column">
            <span>
              ${/* eslint-disable indent */
                multiLesson.lessons
                  .map(l => {
                    let cssClass = "";
                    let append = "";
                    if (l.substitution !== undefined && !isBreak) {
                      if (l.substitution.type === "Entfall") cssClass = "line-through-red";
                      else if (l.subjectNameSubstitution.includes(l.substitution.subject)) cssClass = "fst-italic";
                      else {
                        cssClass = "line-through-yellow";
                        append = ` <span class="text-yellow fw-bold">${escapeHTML(l.substitution.subject)}</span>`;
                      }
                    }
                    return `<span class="${cssClass}">${escapeHTML(l.subjectNameShort)}</span>${append}`;
                  })
                  .join(" / ")
                /* eslint-enable indent */}</span>
            ${/* eslint-disable indent */
              multiLesson.lessons
                .map(l => {
                  if (l.substitution !== undefined && !isBreak) {
                    const color = (l.substitution.type === "Entfall") ? "red" : "yellow";
                    return `<div class="text-${color} fw-bold mt-2">${escapeHTML(l.substitution.type)}</div>`;
                  }
                }).join("")
              /* eslint-enable indent */}
            ${/* eslint-disable indent */
              (multiLesson.events ?? []).map(e => {
                return `<span class="fw-bold mt-0 d-block text-center" data-variant="event-${e.eventTypeId}">${escapeHTML(e.name)}</span>`;
              }).join("").replace("mt-0", "mt-2")
              /* eslint-enable indent */}
          </div>

          <div class="timetable-multi-lesson position-absolute end-0 bottom-0 m-2 rounded-circle bg-secondary-subtle
            ${multiLesson.endLessonNumber > multiLesson.startLessonNumber ? "d-flex" : "d-none"} justify-content-center align-items-center">
            ×${multiLesson.endLessonNumber - multiLesson.startLessonNumber + 1}
          </div>
        </div>
      </div>`;

    const thisLessLesson = $(templateModeLess);

    const templateModeMore = `
      <div class="card ${isNormalBreak ? "border-dashed" : ""}">
        <div class="card-body text-center ${isNormalBreak ? "pt-1 py-1" : "pt-4"}">
          <div class="timetable-more-time position-absolute start-0 top-0 mx-2 my-1 timetable-more-time-start
              ${multiLesson.lessons.every(l =>l.substitution?.type === "Entfall") && !isBreak ? "line-through-red" : ""}
            ">
            ${msToTime(multiLesson.startTime)}
          </div>
          <div class="timetable-more-time position-absolute end-0 top-0 mx-2 my-1 timetable-more-time-end
              ${multiLesson.lessons.every(l => l.substitution?.type === "Entfall") && !isBreak ? "line-through-red" : ""}
            ">
            ${msToTime(multiLesson.endTime)}
          </div>
          <div class="d-flex align-items-center flex-column mx-4">
            <span class="fw-semibold">
              ${/* eslint-disable indent */
                multiLesson.lessons
                  .map(l => {
                    let cssClass = "";
                    let append = "";
                    if (l.substitution !== undefined && !isBreak) {
                      if (l.substitution.type === "Entfall") cssClass = "line-through-red";
                      else if (l.subjectNameSubstitution.includes(l.substitution.subject)) cssClass = "fst-italic";
                      else {
                        cssClass = "line-through-yellow";
                        append = `<span class="text-yellow fw-bold">${escapeHTML(l.substitution.subject)}</span>`;
                      }
                    }
                    return `<span class="${cssClass}">${escapeHTML(l.subjectNameLong)}</span> ${append}`;
                  })
                  .join(" / ")
                /* eslint-enable indent */}</span>

            <span ${isBreak ? "class=\"d-none\"" : ""}>
              <span>
                ${/* eslint-disable indent */
                  multiLesson.lessons
                    .map(l => {
                      let cssClass = "";
                      let append = "";
                      let room = l.room;
                      if (l.substitution !== undefined && !isBreak) {
                        if (l.substitution.type === "Entfall") {
                          cssClass = "line-through-red";
                          if (l.subjectId === -1) room = "----";
                        }
                        else if (l.substitution.room !== l.room) {
                          cssClass = "line-through-yellow";
                          append = ` <span class="text-yellow fw-bold">${l.substitution.room}</span>`;
                          if (l.subjectId === -1) room = "";
                        }
                      }
                      return `<span class="${cssClass}">${escapeHTML(room)}</span>${append}`;
                    })
                    .join(" / ")
                  /* eslint-enable indent */}</span>,
              <span>
                ${/* eslint-disable indent */
                  multiLesson.lessons
                    .map(l => {
                      let cssClass = "";
                      let append = "";
                      let teacher = l.teacherName;
                      if (l.substitution !== undefined && !isBreak) {
                        if (l.substitution.type === "Entfall") {
                          cssClass = "line-through-red";
                          if (l.subjectId === -1) teacher = "----";
                        }
                        else if (!(l.teacherNameSubstitution ?? []).includes(l.substitution.teacher)) {
                          cssClass = "line-through-yellow";
                          append = ` <span class="text-yellow fw-bold">${l.substitution.teacher}</span>`;
                          if (l.subjectId === -1) teacher = "";
                        }
                      }
                      return `<span class="${cssClass}">${escapeHTML(teacher)}</span>${append}`;
                    })
                    .join(" / ")
                  /* eslint-enable indent */}</span>
            </span>
            ${/* eslint-disable indent */
              multiLesson.lessons
                .map(l => {
                  if (l.substitution !== undefined && !isBreak) {
                    const color = (l.substitution.type === "Entfall") ? "red" : "yellow";
                    return `
                      <div class="text-${color} fw-bold mt-2">${escapeHTML(l.substitution.type)}</div>
                      <div class="text-${color}">${escapeHTML(l.substitution.text)}</div>
                    `;
                  }
                }).join("")
              /* eslint-enable indent */}
            ${/* eslint-disable indent */
              (multiLesson.events ?? []).map(e => {
                return `
                  <span class="fw-bold mt-2 d-block text-center" data-variant="event-${e.eventTypeId}">${escapeHTML(e.name)}</span>
                  <span class="text-centered-block rich-text" data-variant="event-${e.eventTypeId}" data-event-type-id="${e.eventTypeId}"
                    >${escapeHTML(e.description ?? "")}</span>
                `;
              }).join("")
              /* eslint-enable indent */}
          </div>

          <div class="timetable-multi-lesson position-absolute end-0 bottom-0 m-2 rounded-circle bg-secondary-subtle
            ${multiLesson.endLessonNumber > multiLesson.startLessonNumber ? "d-flex" : "d-none"} justify-content-center align-items-center">
            ×${multiLesson.endLessonNumber - multiLesson.startLessonNumber + 1}
          </div>
        </div>
      </div>`;

    const thisMoreLesson = $(templateModeMore);
    $("#timetable-less").append(thisLessLesson);
    $("#timetable-more").append(thisMoreLesson);
    thisMoreLesson.find(".rich-text").each(function () {
      richTextToHtml($(this).text(), $(this), {
        showMoreButton: true,
        showMoreButtonChange: b => b.addClass("event-" + $(this).attr("data-event-type-id")),
        parseLinks: true,
        merge: true
      });
    });
  };

  if ($("#timetable-less").html() === "") {
    $("#timetable-less, #timetable-more").html("<div class=\"text-secondary text-center\">Kein Stundenplan für diesen Tag.</div>");
  }

  updateTimetableFeedback();
};

function updateShownTimetable(): void {
  if ([0, 6].includes(selectedDate.getDay())) {
    $("#timetable-less").addClass("d-none");
    $("#timetable-more").addClass("d-none");
  }
  else if ($("#timetable-mode-less").prop("checked")) {
    $("#timetable-less").removeClass("d-none");
    $("#timetable-more").addClass("d-none");
    localStorage.setItem("timetableMode", "less");
  }
  else if ($("#timetable-mode-more").prop("checked")) {
    $("#timetable-less").addClass("d-none");
    $("#timetable-more").removeClass("d-none");
    localStorage.setItem("timetableMode", "more");
  }
  else {
    $("#timetable-less").addClass("d-none");
    $("#timetable-more").addClass("d-none");
    localStorage.setItem("timetableMode", "none");
  }
}

async function updateTimetableFeedback(): Promise<void> {
  function lessonToText(l: TimetableData, showMoreInfo: boolean): string {
    return (
      (l.events
        ? toCommaAndAnd((l.events).map(e => `<span class="fw-bold" data-variant="event-${e.eventTypeId}">${e.name}</span>`)) + " während "
        : "")

      + (showMoreInfo
        ? (
          diff => diff === 1 ? "" : `einer <b>${(diff === 2 ? "Doppelstunde" : diff + "-fach Stunde")}</b> `
        )(l.endLessonNumber - l.startLessonNumber + 1)
        : "")

      + l.lessons.map(l => {
        if (l.substitution) {
          if (l.substitution.type === "Entfall") {
            return `<b class="text-danger">Entfall</b> (Eigentlich ${l.subjectNameLong})`;
          }
          const sameSubject = l.subjectNameSubstitution.includes(l.substitution.subject);
          const sameRoom = l.room === l.substitution.room;
          return (
            sameSubject ? l.subjectNameLong : `<b class="text-yellow">${l.substitution.subject}</b>`)
            + (showMoreInfo ? " in " + (sameRoom ? l.room : `<b class="text-yellow">${l.substitution.room}</b>`) : "")
            + (sameSubject ? "" : ` (Eigentlich ${l.subjectNameLong})`);
        }
        else {
          return `<b>${l.subjectNameLong}</b>` + (showMoreInfo && l.subjectId !== -1 ? ` in <b>${l.room}</b>` : "");
        }
      }

      ).join(" bzw. ")
    );
  }
  const nowD = new Date();
  const now = (nowD.getHours() * 60 * 60 + nowD.getMinutes() * 60 + nowD.getSeconds()) * 1000;

  if (!isSameDay(nowD, selectedDate)) {
    $("#timetable-feedback").addClass("d-none");
    return;
  }
  $("#timetable-feedback").removeClass("d-none").find("i").hide();
  if ([0, 6].includes(selectedDate.getDay())) {
    $("#timetable-feedback-happy").show();
    $("#timetable-feedback span").text("Heute kein Unterricht!");
    return;
  }

  const timetableData = await loadTimetableData(selectedDate);
  const isReal = (l: TimetableData): boolean => l.lessons.some(l => (l.subjectId !== -1 || l.substitution) && l.substitution?.type !== "Entfall");
  const currentLesson = timetableData.find(l => l.startTime < now && l.endTime > now);
  const nextRealLesson = timetableData.filter(l => l.startTime > now && isReal(l)).sort((l1, l2) => l1.startTime - l2.startTime)[0];
  const hasBegun = timetableData.some(l => l.startTime < now && isReal(l));

  let html: string;
  $("#timetable-feedback-info").show();
  if (currentLesson && isReal(currentLesson)) {
    // For every timeslot (if merged two lessons of a double lesson): add the time from start (or now) till the end
    const timeLeft = currentLesson.lessonTimes.reduce((acc, timeslot) => {
      if (timeslot.endTime < now) return acc;
      else return acc + timeslot.endTime - Math.max(timeslot.startTime, now);
    }, 0);

    if (nextRealLesson) {
      html = `Noch <b>${getTimeLeftString(timeLeft)}</b>
        ${lessonToText(currentLesson!, false)}, dann weiter mit ${lessonToText(nextRealLesson, true)}.`;
    }
    else {
      html = `Noch <b>${getTimeLeftString(timeLeft)}</b> ${lessonToText(currentLesson!, false)}, danach ist der Unterricht für heute vorbei!`;
    }
  }
  else if (!nextRealLesson) {
    html = "Der Unterricht ist für heute vorbei!";
    $("#timetable-feedback-info").hide();
    $("#timetable-feedback-happy").show();
  }
  else if (hasBegun) {
    html = `Der Unterricht geht in <b>${getTimeLeftString(nextRealLesson.startTime - now)}</b> mit ${lessonToText(nextRealLesson, true)} weiter.`;
  }
  else {
    html = `Der Unterricht beginnt in <b>${getTimeLeftString(nextRealLesson.startTime - now)}</b> mit ${lessonToText(nextRealLesson, true)}.`;
  }

  $("#timetable-feedback span").html(html);
}

async function renameCalendarMonthYear(): Promise<void> {
  $("#calendar-month-year").text(`${monthNames[selectedDate.getMonth()]} ${selectedDate.getFullYear()}`);
}

function slideCalendar(direction: "l" | "r", transition: string, slideTime: number): Promise<void> {
  selectedNewDay = false;
  return new Promise<void>(resolve => {
    if (!animationCalendar) {
      transition = "";
      slideTime = 0;
    }

    // Get the new content and append it to the new calendar
    updateCalendarContent("#calendar-new");

    // Position the calendar left / right of the visible spot
    $(".calendar").css("transition", "");
    $("#calendar-new").css("transform", `translateX(${direction === "r" ? "100%" : "-100%"})`);
    $("#calendar-new").removeClass("d-none");

    // Wait shortly, so the styles can apply
    setTimeout(() => {
      // Slide the old calendar out and the new one in
      $(".calendar").css("transition", transition);
      $("#calendar-old").css("transform", `translateX(${direction === "r" ? "-100%" : "100%"})`);
      $("#calendar-new").css("transform", "translateX(0%)");

      renameCalendarMonthYear();

      // Wait until the calendars finished sliding
      setTimeout(() => {
        // Save the new html in the old calendar
        $("#calendar-old").html($("#calendar-new").html());

        // Position the old calendar in the visible spot, hide the new calendar
        $(".calendar").css("transition", "");
        $("#calendar-old").css("transform", "");
        $("#calendar-new").addClass("d-none");

        // The calendar isn't moving anymore
        calendarMoving = false;
        resolve();
      }, slideTime);
    }, 20);
    renderEventList();
    renderHomeworkList();
    renderSubstitutionList();
    renderTimetable();
  });
}

export function init(): Promise<void> {
  justCheckedHomeworkId = -1;
  animations = JSON.parse(localStorage.getItem("animations") ?? "true") as boolean;
  animationCalendar = JSON.parse(localStorage.getItem("animation-calendar") ?? "null") ?? animations;

  $(".calendar-move-button").on("click", function () {
    // If the calendar is already moving, stop; else set it moving
    if (calendarMoving) {
      return;
    }
    calendarMoving = true;

    // Save whether the user clicked left or right
    let direction: "l" | "r";
    if ($(this).attr("id") === "calendar-r-btn") {
      direction = "r";
    }
    else {
      direction = "l";
    }

    if (calendarMode === "week") {
      if (direction === "r") selectedDate.setDate(selectedDate.getDate() + 7);
      if (direction === "l") selectedDate.setDate(selectedDate.getDate() - 7);
    }
    else {
      if (direction === "r") selectedDate.setMonth(selectedDate.getMonth() + 1);
      if (direction === "l") selectedDate.setMonth(selectedDate.getMonth() - 1);
    }

    slideCalendar(direction, "transform 0.75s ease", 750);
  });

  $(".calendar-month-year-move-button").on("click", function () {
    // If the calendar is already moving, stop; else set it moving
    if (calendarMoving) {
      return;
    }
    calendarMoving = true;

    // Save whether the user clicked left or right
    let direction;
    if ($(this).attr("id") === "calendar-month-year-r-btn") {
      direction = "r";
    }
    else {
      direction = "l";
    }

    if (calendarMode === "week") {
      if (direction === "r") selectedDate.setMonth(selectedDate.getMonth() + 1);
      if (direction === "l") selectedDate.setMonth(selectedDate.getMonth() - 1);
    }
    else {
      if (direction === "r") selectedDate.setFullYear(selectedDate.getFullYear() + 1);
      if (direction === "l") selectedDate.setFullYear(selectedDate.getFullYear() - 1);
    }
    updateCalendarContent("#calendar-old");
    renameCalendarMonthYear();
    calendarMoving = false;
  });

  function swipe(): void {
    if (Math.abs(swipeXEnd - swipeXStart) > 50) {
      // If the calendar is already moving, stop; else set it moving
      if (calendarMoving) {
        return;
      }
      calendarMoving = true;

      // Save whether the user swiped left or right
      let direction: "l" | "r";
      if (calendarMode === "week") {
        if (swipeXEnd - swipeXStart < 0) {
          direction = "r";
          selectedDate.setDate(selectedDate.getDate() + 7);
        }
        else {
          direction = "l";
          selectedDate.setDate(selectedDate.getDate() - 7);
        }
      }
      else if (swipeXEnd - swipeXStart < 0) {
        direction = "r";
        selectedDate.setMonth(selectedDate.getMonth() + 1);
      }
      else {
        direction = "l";
        selectedDate.setMonth(selectedDate.getMonth() - 1);
      }

      slideCalendar(direction, "transform 0.75s ease", 750);
    }
  }

  let swipeXStart: number;
  let swipeXEnd: number;
  let swipeYStart: number;
  let swipeYEnd: number;
  $("#calendar-wrapper").on("touchstart", ev => {
    swipeXStart = ev.originalEvent?.touches[0].clientX ?? 0;
    swipeYStart = ev.originalEvent?.touches[0].clientY ?? 0;
    swipeXEnd = swipeXStart;
    swipeYEnd = swipeYStart;
  });
  $("#calendar-wrapper").on("touchmove", ev => {
    swipeXEnd = ev.originalEvent?.touches[0].clientX ?? 0;
    swipeYEnd = ev.originalEvent?.touches[0].clientY ?? 0;
    if (Math.abs(swipeYEnd - swipeYStart) < Math.abs(swipeXEnd - swipeXStart)) {
      ev.originalEvent?.preventDefault();
    }
  });
  $("#calendar-wrapper").on("touchend", () => {
    swipe();
  });

  $("#calendar-wrapper").on("mousedown", ev => {
    swipeXStart = ev.originalEvent?.clientX ?? 0;
    swipeXEnd = swipeXStart;
  });
  $("#calendar-wrapper").on("mousemove", ev => {
    swipeXEnd = ev.originalEvent?.clientX ?? 0;
  });
  $("#calendar-wrapper").on("mouseup", () => {
    swipe();
  });

  $("#calendar-today-btn").on("click", () => {
    if (isSameDay(selectedDate, new Date())) {
      return;
    }
    // If the calendar is already moving, stop; else set it moving
    if (calendarMoving) {
      return;
    }

    selectedDate = new Date();

    updateCalendarContent("#calendar-old");
    renameCalendarMonthYear();
    renderEventList();
    renderHomeworkList();
    renderSubstitutionList();
    renderTimetable();
  });

  function updateCalenderMoveButtonAriaLabels(): void {
    if (calendarMode === "week") {
      $("#calendar-month-year-l-btn").attr("aria-label", "Vorheriger Monat");
      $("#calendar-month-year-r-btn").attr("aria-label", "Nächster Monat");
      $("#calendar-l-btn").attr("aria-label", "Vorherige Woche");
      $("#calendar-r-btn").attr("aria-label", "Nächste Woche");
    }
    else {
      $("#calendar-month-year-l-btn").attr("aria-label", "Vorheriges Jahr");
      $("#calendar-month-year-r-btn").attr("aria-label", "Nächstes Jahr");
      $("#calendar-l-btn").attr("aria-label", "Vorheriger Monat");
      $("#calendar-r-btn").attr("aria-label", "Nächster Monat");
    }
  }

  calendarMode = localStorage.getItem("calendarMode") ?? "week";
  updateCalenderMoveButtonAriaLabels();
  $(`#calendar-${calendarMode}-btn`).addClass("d-none");

  $("#calendar-month-btn").on("click", () => {
    selectedNewDay = false;
    calendarMode = "month";
    updateCalenderMoveButtonAriaLabels();
    localStorage.setItem("calendarMode", calendarMode);
    $("#calendar-week-btn").removeClass("d-none");
    $("#calendar-month-btn").addClass("d-none");
    updateCalendarContent("#calendar-old");
  });

  $("#calendar-week-btn").on("click", () => {
    selectedNewDay = false;
    calendarMode = "week";
    updateCalenderMoveButtonAriaLabels();
    localStorage.setItem("calendarMode", calendarMode);
    $("#calendar-month-btn").removeClass("d-none");
    $("#calendar-week-btn").addClass("d-none");
    updateCalendarContent("#calendar-old");
  });

  $("#app").on("click", ".days-overview-day", async function () {
    selectedNewDay = true;
    const day = Number.parseInt($(this).data("day"));
    const newSelectedDate = (await monthDates())[Number.parseInt($(this).data("week"))][day === 0 ? 6 : day - 1];
    if (isSameDay(selectedDate, newSelectedDate)) {
      return;
    }
    selectedDate = newSelectedDate;
    $("#calendar-old").find(".days-overview-selected").removeClass("days-overview-selected");
    $(this).addClass("days-overview-selected");
    updateCalendarContent("#calendar-old");
    renameCalendarMonthYear();
    renderEventList();
    renderHomeworkList();
    renderSubstitutionList();
    renderTimetable();
  });

  selectedDate = new Date();
  selectedNewDay = false;

  // Save whether the calendar is currently moving (It shouldn't be moved then, as bugs could appear)
  calendarMoving = false;

  // Set the visible content of the calendar to today's week
  updateCalendarContent("#calendar-old");

  renameCalendarMonthYear();

  setInterval(updateTimetableFeedback,  30 * 1000); // Update every 30s

  // Request checking the homework on clicking its checkbox
  $("#app").on("click", ".homework-check", function () {
    const homeworkId = $(this).data("id");
    checkHomework(homeworkId);
  });

  $("#timetable-mode input").each(function () {
    $(this).on("click", () => {
      updateShownTimetable();
    });
    $(this).prop("checked", false);
  });

  $("#timetable-mode-" + (localStorage.getItem("timetableMode") ?? "less")).prop("checked", true);

  $("#substitutions-mode input").each(function () {
    $(this).on("click", () => {
      updateSubstitutionsMode();
    });
    $(this).prop("checked", false);
  });

  $("#substitutions-mode-" + (localStorage.getItem("substitutionsMode") ?? "class")).prop("checked", true);
    
  return Promise.resolve();
}

let justCheckedHomeworkId: number;
let animations: boolean;
let animationCalendar: boolean;
let selectedDate: Date = new Date();
let selectedNewDay: boolean;
// Save whether the calendar is currently moving (It shouldn't be moved then, as bugs could appear)
let calendarMoving: boolean;
let calendarMode: string;
// Is a list of the dates (number of day in the month) of the week which is currently selected
const monthDates = createDataAccessor<MonthDates>("monthDates", { reload: loadMonthDates });

(await homeworkData.init()).on("update", onlyThisSite(renderHomeworkList));
(await homeworkCheckedData.init()).on("update", onlyThisSite(renderHomeworkList));
(await subjectData.init()).on("update", onlyThisSite(renderHomeworkList));
(await eventData.init()).on("update", onlyThisSite(() => {
  renderEventList();
  updateCalendarContent("#calendar-old");
  renderTimetable();
}));
(await eventTypeData.init());
(await lessonData.init()).on("update", onlyThisSite(renderTimetable));
(await teamsData.init()).on("update", onlyThisSite(() => {
  renderHomeworkList();
  renderEventList();
  updateCalendarContent("#calendar-old");
  renderTimetable();
}));
(await substitutionsData.init()).on("update", onlyThisSite(renderSubstitutionList));
(await classSubstitutionsData.init()).on("update", onlyThisSite(() => {
  renderSubstitutionList();
  renderTimetable();
}));

(await joinedTeamsData.init()).on("update", onlyThisSite(() => {
  renderHomeworkList();
  renderEventList();
  updateCalendarContent("#calendar-old");
  renderTimetable();
}));

export async function renderAllFn(): Promise<void> {
  await renderHomeworkList();
  await renderEventList();
  await renderSubstitutionList();
  await renderTimetable();
};

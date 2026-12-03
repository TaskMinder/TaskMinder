import { prisma } from "../config/prisma.js";
import { ALL_TEAMS, BREAK_SUBJECT, OTHER_SUBJECT } from "../config/constants.js";
import { Session, SessionData } from "express-session";
import { throwError } from "./common.functions.js";

function checkUsername(username: string): boolean {
  return /^\w{4,20}$/.test(username);
}

async function isValidEventTypeId(eventTypeId: number, session: Session & Partial<SessionData>): Promise<void> {
  const eventTypeExists = await prisma.eventType.findUnique({
    where: {
      eventTypeId: eventTypeId,
      classId: parseInt(session.classId!, 10)
    }
  });
  if (!eventTypeExists) {
    throwError("Not Found", 404, "Invalid eventTypeId (eventType does not exist) for this class: " + eventTypeId);
  }
}

async function isValidTeamId(teamId: number, session: Session & Partial<SessionData>): Promise<void> {
  if (teamId !== ALL_TEAMS) {
    const teamExists = await prisma.team.findUnique({
      where: {
        teamId: teamId,
        classId: parseInt(session.classId!, 10)
      }
    });
    if (!teamExists) {
      throwError("Not Found", 404, "Invalid teamId (Team does not exist) for this class: " + teamId);
    }
  }
  else {
    return;
  }
}

// @codescene(disable:"Code Duplication")
// see explaination for isValidTeamId
async function isValidSubjectId(subjectId: number, session: Session & Partial<SessionData>): Promise<void> {
  // homework without subject or break in the timetable
  if (subjectId !== OTHER_SUBJECT && subjectId !== BREAK_SUBJECT) {
    const subjectExists = await prisma.subjects.findUnique({
      where: {
        subjectId: subjectId,
        classId: parseInt(session.classId!, 10)
      }
    });
    if (!subjectExists) {
      throwError("Not Found", 404, "Invalid subjectId (Subject does not exist) for this class: " + subjectId);
    }
  }
  else {
    return;
  }
}

function isValidColor(color: string): void {
  const hexColorRegex = /^#[0-9a-f]{6}$/i;
  const colorValid = hexColorRegex.test(color);
  if (!colorValid) {
    throwError("Bad Request", 400, "Color must be a 6-digit hex code");
  }
  else {
    return;
  }
}

// checks if submission date is after/equal to assignment date
function dateChecker(startDate: number, endDate: number): void {
  if (startDate > endDate) {
    throwError("Bad Request", 400, "startDate/assignmentDate is after endDate/submissionDate");
  }
}

function lessonDateEventAtLeastOneNull(endDate: number | null, lesson: string | null): void {
  if (
    !(
      ["", undefined, null].includes(endDate as string | null | undefined) ||
      ["", undefined, null].includes(lesson as string | null | undefined)
    )
  ) {
    throwError("Unprocessable Entity", 422, "Only one entry (lesson or endDate) are allowed");
  }
}

export {
  checkUsername,
  isValidColor,
  isValidSubjectId,
  isValidTeamId,
  isValidEventTypeId,
  lessonDateEventAtLeastOneNull,
  dateChecker
};

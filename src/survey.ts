import { ConflictException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import type { Subject } from '@prisma/client';
import { z } from 'zod';
import { adminContext, requireAdminTransaction } from './admin';
import { policyTransaction } from './database';
import { schoolActive } from './game-identity';
import type { PassportService } from './passport.service';
import { verifiedStudentId } from './school-identity';
import { hash } from './security';
import { statisticsWorkbook, withStatisticsExportSlot } from './statistics-export';

export const survey = { id: 'winter-study-2026', title: '겨울방학 스터디 모집', question: '주간 디스코드 모임 참여가능시간', timezone: 'Asia/Seoul', days: ['월', '화', '수', '목', '금'], startHour: 11, slotsPerDay: 24, slotMinutes: 30, consentVersion: '2026-12-30.1' };
export const surveyResponseSchema = z.object({ slots: z.array(z.number().int().min(0).max(119)).max(120), unavailable: z.boolean(), consentAccepted: z.literal(true), consentVersion: z.literal(survey.consentVersion) }).strict().refine(v => new Set(v.slots).size === v.slots.length && (v.unavailable ? v.slots.length === 0 : v.slots.length > 0));
type Input = z.infer<typeof surveyResponseSchema>;
const time = (slot: number) => String(11 + Math.floor(slot / 2)).padStart(2, '0') + ':' + (slot % 2 ? '30' : '00');
export function dayTimes(slots: number[], day: number) {
  const selected = new Set(slots);
  const ranges: string[] = [];
  let start = -1;
  for (let t = 0; t <= 24; t++) {
    if (t < 24 && selected.has(day * 24 + t)) { if (start < 0) start = t; }
    else if (start >= 0) { ranges.push(time(start) + '–' + time(t)); start = -1; }
  }
  return ranges.join(', ');
}
function identity(p: PassportService, s: Subject) {
  if (!schoolActive(s)) throw new ForbiddenException({ code: 'university_login_required' });
  const studentId = verifiedStudentId(s, p.config.encryptionKey);
  if (!studentId) throw new ForbiddenException({ code: 'survey_student_id_required' });
  return { displayName: s.displayName, studentId, membershipStatus: p.membershipAccessStatus(s) };
}
function portal(p: PassportService, req: Request) {
  if (p.host(req) !== new URL(p.config.webOrigin).host) throw new ForbiddenException({ code: 'invalid_host' });
}
export async function getStudySurvey(p: PassportService, req: Request) {
  portal(p, req);
  const c = await p.context(req, true);
  const person = identity(p, c.session.subject!);
  const previous = await p.db.surveyResponse.findUnique({ where: { surveyId_subjectId: { surveyId: survey.id, subjectId: c.session.subjectId! } }, select: { slots: true, unavailable: true, updatedAt: true } });
  return { survey, identity: person, response: previous };
}
export async function saveStudySurvey(p: PassportService, req: Request, input: Input) {
  portal(p, req);
  const c = await p.mutation(req);
  return policyTransaction(p.db, async tx => {
    const current = await tx.webSession.findUnique({ where: { id: c.session.id }, include: { subject: true } });
    if (!current?.subject || current.tokenHash !== hash(c.token) || current.audienceHost !== p.host(req) || current.expiresAt <= new Date()) throw new UnauthorizedException({ code: 'session_required' });
    const person = identity(p, current.subject);
    const key = { surveyId: survey.id, subjectId: current.subject.id };
    const data = { slots: [...input.slots].sort((a,b) => a-b), unavailable: input.unavailable, membershipStatus: person.membershipStatus, consentVersion: survey.consentVersion };
    const result = await tx.surveyResponse.upsert({ where: { surveyId_subjectId: key }, create: { ...key, ...data }, update: data, select: { slots: true, unavailable: true, updatedAt: true } });
    return { response: result };
  });
}
type ResponseSummary = { slots: number[]; unavailable: boolean };
export function summarize(rows: ResponseSummary[]) {
  const counts = Array<number>(120).fill(0);
  let unavailable = 0;
  for (const row of rows) { if (row.unavailable) unavailable++; else for (const slot of row.slots) if (slot >= 0 && slot < 120) counts[slot] = (counts[slot] ?? 0) + 1; }
  return { total: rows.length, available: rows.length - unavailable, unavailable, counts };
}
export async function adminStudySurvey(p: PassportService, req: Request) {
  await adminContext(p, req);
  const rows = await p.db.surveyResponse.findMany({ where: { surveyId: survey.id }, select: { slots: true, unavailable: true }, take: 5001 });
  if (rows.length > 5000) throw new ConflictException({ code: 'statistics_export_too_large' });
  return { survey, ...summarize(rows) };
}
const membership = (status: string) => status === 'active' ? '회원' : status === 'revoked' ? '비회원' : '명부 확인 필요';
export async function exportStudySurvey(p: PassportService, req: Request) {
  const actor = await adminContext(p, req, true);
  return withStatisticsExportSlot(async () => {
    const { rows, counts } = await policyTransaction(p.db, async tx => {
      await requireAdminTransaction(p, tx, actor);
      const answers = await tx.surveyResponse.findMany({ where: { surveyId: survey.id }, include: { subject: true }, orderBy: { createdAt: 'asc' }, take: 5001 });
      if (answers.length > 5000) throw new ConflictException({ code: 'statistics_export_too_large' });
      const rows: (string | number)[][] = [['이름', '학번', '제출 당시 소모임 회원 여부', '참여 어려움', ...survey.days.map(day => day + '요일 (KST)'), '최근 제출 시각 (KST)']];
      for (const a of answers) rows.push([a.subject.displayName, verifiedStudentId(a.subject, p.config.encryptionKey) ?? '', membership(a.membershipStatus), a.unavailable ? '예' : '아니오', ...survey.days.map((_, d) => dayTimes(a.slots, d)), new Date(a.updatedAt.getTime() + 9*3600000).toISOString().slice(0,19).replace('T',' ')]);
      const summary = summarize(answers);
      const counts: (string | number)[][] = [['시간 (KST)', ...survey.days.map(day => day + '요일')]];
      for (let t = 0; t < 24; t++) counts.push([time(t) + '–' + time(t+1), ...survey.days.map((_,d) => summary.counts[d*24+t] ?? 0)]);
      counts.push(['전체 응답', summary.total], ['참여 가능', summary.available], ['참여 어려움', summary.unavailable]);
      await tx.auditEvent.create({ data: { action: 'admin.survey_export', actorSubjectId: actor.session.subjectId, objectId: survey.id, details: { rowCount: answers.length } } });
      return { rows, counts };
    });
    return statisticsWorkbook(rows, counts, true);
  });
}

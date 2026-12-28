import { describe, expect, it } from 'vitest';

import {
  agentStatus,
  bugFix,
  checkMessage,
  defaultMessage,
  failedImportCause,
  failedImportError,
  failedImportOutcome,
  messageLanguages,
  openableLink,
  sameProblem,
  type FailedImport,
} from './failedImports';
import { MESSAGE_LANGUAGES } from './adminMessageForm';

const row = (over: Partial<FailedImport>) => ({ status: 'sent', seen_at: null, clicked_at: null, ...over }) as FailedImport;

describe('defaultMessage', () => {
  it("is in the cook's language and English, each with the recipe's title in it", () => {
    const content = defaultMessage('he', 'Cake', { he: 'עוגה' });
    expect(Object.keys(content)).toEqual(['he', 'en']);
    expect(content.he.body).toContain('עוגה');
    expect(content.en.body).toContain('Cake');
  });

  it('can be sent as it is in every app language', () => {
    for (const { code } of MESSAGE_LANGUAGES) {
      expect(messageLanguages(code)).toContain(code);
      expect(checkMessage(defaultMessage(code, 'Cake')).error).toBeNull();
    }
  });

  it('is in English alone when the language is unknown', () => {
    expect(messageLanguages(null)).toEqual(['en']);
    expect(messageLanguages('fr')).toEqual(['en']);
  });
});

describe('checkMessage', () => {
  it('trims, and refuses an empty or a too long part', () => {
    const ok = checkMessage({ en: { title: ' Hi ', body: ' B ', primaryLabel: ' Go ' } });
    expect(ok.content).toEqual({ en: { title: 'Hi', body: 'B', primaryLabel: 'Go' } });
    expect(checkMessage({ en: { title: 'Hi', body: '  ', primaryLabel: 'Go' } }).error).toMatch(/Fill in/);
    expect(checkMessage({ en: { title: 'x'.repeat(121), body: 'B', primaryLabel: 'Go' } }).error).toMatch(/Too long/);
  });
});

describe('bugFix', () => {
  const bug = (over: Partial<FailedImport>) => bugFix(row({ agent_state: 'needs_you', agent_finding: 'bug', ...over }));

  it('links the fix, and says who has to act when there is none', () => {
    expect(bug({ bug_state: 'proposed', bug_pr_url: 'https://github.com/a/b/pull/1' })?.link).toContain('/pull/1');
    expect(bug({ bug_state: 'working' })?.text).toContain('working');
    expect(bug({ bug_state: 'cannot', bug_note: 'Why' })?.note).toBe('Why');
    expect(bug({ bug_state: null })?.text).toContain('needs a person');
  });

  it('is silent about a case that is not a bug', () => {
    expect(bug({ agent_finding: 'incomplete', bug_state: 'proposed' })).toBeNull();
  });
});

describe('the list', () => {
  it('says what became of a closed case', () => {
    expect(failedImportOutcome(row({})).text).toBe('Sent, not seen yet');
    expect(failedImportOutcome(row({ seen_at: 'x' })).text).toBe('Sent, seen by the cook');
    expect(failedImportOutcome(row({ seen_at: 'x', clicked_at: 'x' })).text).toBe('Sent, opened by the cook');
    expect(failedImportOutcome(row({ status: 'worked' })).text).toBe('Worked on a later try');
    expect(failedImportOutcome(row({ status: 'dismissed' })).text).toBe('Set aside');
  });

  it('says where the agent is, and flags a problem several cooks hit', () => {
    expect(agentStatus(row({ agent_state: 'prepared' })).label).toBe('Recipe ready');
    expect(agentStatus(row({ agent_state: 'needs_you', agent_finding: 'bug' })).tone).toBe('bad');
    expect(agentStatus(row({ agent_state: 'needs_you', agent_finding: 'new_one' })).label).toBe('Needs you');
    expect(agentStatus(row({ agent_state: 'waiting' })).label).toBe('Pinch will look');
    expect(sameProblem(row({ same_cooks: 1, failure_code: 'site_busy' }))).toBeNull();
    expect(sameProblem(row({ same_cooks: 3, failure_code: 'site_busy' }))).toContain('may be a bug');
    expect(sameProblem(row({ same_cooks: 3, failure_code: 'post_private' }))).not.toContain('bug');
    expect(failedImportOutcome(row({ emailed_at: 'x' })).text).toBe('Sent, not seen yet, emailed');
  });

  it('names causes, and shows a new code as it is', () => {
    expect(failedImportCause('instagram_age_restricted')).toBe('Instagram limits this post by age');
    expect(failedImportCause('some_new_code')).toBe('some new code');
  });

  it('only makes web addresses clickable', () => {
    expect(openableLink('https://x.example/a')).toBe('https://x.example/a');
    expect(openableLink('javascript:alert(1)')).toBeNull();
    expect(openableLink('not a link')).toBeNull();
  });

  it("puts the database's refusals in words", () => {
    expect(failedImportError({ message: 'case_closed' })).toMatch(/already closed/);
    expect(failedImportError(new Error('network'))).toBeNull();
  });
});

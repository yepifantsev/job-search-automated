import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateLatexTemplate,
  STARTER_RESUME_TEX,
  STARTER_COVER_LETTER_TEX,
} from '../web/src/lib/latex-validator.js';

describe('LaTeX Template Validator', () => {
  it('validates starter resume and cover letter templates cleanly', () => {
    assert.deepEqual(validateLatexTemplate(STARTER_RESUME_TEX, ['%%TAILORED_SUMMARY%%']), {
      valid: true,
      errors: [],
    });
    assert.deepEqual(
      validateLatexTemplate(STARTER_COVER_LETTER_TEX, ['%%COMPANY_NAME%%', '%%COVER_LETTER_BODY%%']),
      { valid: true, errors: [] }
    );
  });

  it('flags missing required placeholders', () => {
    const broken = STARTER_RESUME_TEX.replace('%%TAILORED_SUMMARY%%', 'Static text');
    const res = validateLatexTemplate(broken, ['%%TAILORED_SUMMARY%%']);
    assert.equal(res.valid, false);
    assert.match(res.errors[0], /%%TAILORED_SUMMARY%%/);
  });

  it('handles %%PLACEHOLDER%% tokens wrapped inside curly braces without false comment truncation', () => {
    const wrappedPlaceholder = `\\documentclass{article}
\\begin{document}
\\textbf{%%COMPANY_NAME%%}
%%COVER_LETTER_BODY%%
\\end{document}`;

    assert.deepEqual(
      validateLatexTemplate(wrappedPlaceholder, ['%%COMPANY_NAME%%', '%%COVER_LETTER_BODY%%']),
      { valid: true, errors: [] }
    );
  });

  it('detects unclosed curly braces while ignoring comments and escaped braces', () => {
    const validEscaped = `\\documentclass{article}
\\begin{document}
% Unclosed brace in comment { should be ignored
Literal braces \\{ and \\} work. %%TAILORED_SUMMARY%%
\\end{document}`;
    assert.equal(validateLatexTemplate(validEscaped, ['%%TAILORED_SUMMARY%%']).valid, true);

    const unclosed = `\\documentclass{article}
\\begin{document}
\\textbf{Broken bold %%TAILORED_SUMMARY%%
\\end{document}`;
    const res = validateLatexTemplate(unclosed, ['%%TAILORED_SUMMARY%%']);
    assert.equal(res.valid, false);
    assert.match(res.errors[0], /Unclosed "\{"/);
  });
});

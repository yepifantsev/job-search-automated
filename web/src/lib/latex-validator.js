export function validateLatexTemplate(tex, requiredPlaceholders = []) {
  const source = String(tex || '');
  const errors = [];

  if (!source.trim()) {
    return { valid: false, errors: ['Template cannot be empty.'] };
  }

  if (!/\\documentclass/.test(source)) {
    errors.push('Missing \\documentclass declaration.');
  }
  if (!/\\begin\{document\}/.test(source)) {
    errors.push('Missing \\begin{document}.');
  }
  if (!/\\end\{document\}/.test(source)) {
    errors.push('Missing \\end{document}.');
  }

  for (const placeholder of requiredPlaceholders) {
    if (!source.includes(placeholder)) {
      errors.push(`Missing required placeholder: ${placeholder}`);
    }
  }

  // Check balanced curly braces outside comments and escaped braces
  const openStack = [];
  const lines = source.split(/\r?\n/);

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    // Replace %%PLACEHOLDER%% tokens so their %% delimiters aren't treated as LaTeX comments
    const line = lines[lineIdx].replace(/%%[A-Z0-9_]+%%/g, 'PLACEHOLDER');
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '\\') {
        i++; // Skip escaped char (\{, \}, \%, \\)
        continue;
      }
      if (ch === '%') {
        break; // Rest of line is a LaTeX comment
      }
      if (ch === '{') {
        openStack.push(lineIdx + 1);
      } else if (ch === '}') {
        if (openStack.length === 0) {
          errors.push(`Unexpected closing "}" on line ${lineIdx + 1}.`);
          return { valid: false, errors };
        }
        openStack.pop();
      }
    }
  }

  if (openStack.length > 0) {
    errors.push(
      `Unclosed "{" opened on line ${openStack[openStack.length - 1]} (${openStack.length} unclosed).`
    );
  }

  return { valid: errors.length === 0, errors };
}

export const STARTER_RESUME_TEX = `\\documentclass[11pt,letterpaper]{article}
\\usepackage[utf8]{inputenc}
\\usepackage[T1]{fontenc}
\\usepackage{helvet}
\\renewcommand{\\familydefault}{\\sfdefault}
\\usepackage[margin=0.55in]{geometry}
\\usepackage{enumitem}
\\usepackage{titlesec}
\\usepackage[hidelinks]{hyperref}

\\pagestyle{empty}
\\setlength{\\parindent}{0pt}
\\setlist[itemize]{nosep, leftmargin=1.4em, itemsep=2pt, topsep=2pt}
\\titleformat{\\section}{\\large\\bfseries\\uppercase}{}{0em}{}[\\titlerule]
\\titlespacing*{\\section}{0pt}{8pt}{4pt}

\\frenchspacing
\\begin{document}

\\begin{center}
  {\\LARGE\\bfseries YOUR NAME}\\\\[3pt]
  City, ST \\enspace|\\enspace (555) 555-5555 \\enspace|\\enspace you@example.com
\\end{center}

\\section{Summary}
%%TAILORED_SUMMARY%%

\\section{Skills}
\\textbf{Languages \\& Frameworks:} TypeScript, Node.js, React, Vue, PostgreSQL

\\section{Experience}
\\textbf{Senior Software Engineer} \\hfill 2022 -- Present\\\\
\\textit{Company Name} \\hfill \\textit{City, ST}
\\begin{itemize}
  \\item Built scalable backend APIs and automated CI/CD pipelines.
\\end{itemize}

\\end{document}
`;

export const STARTER_COVER_LETTER_TEX = `\\documentclass[11pt,letterpaper]{article}
\\usepackage[utf8]{inputenc}
\\usepackage[T1]{fontenc}
\\usepackage{helvet}
\\renewcommand{\\familydefault}{\\sfdefault}
\\usepackage[margin=0.8in]{geometry}
\\usepackage[hidelinks]{hyperref}

\\pagestyle{empty}
\\setlength{\\parindent}{0pt}
\\setlength{\\parskip}{10pt}

\\frenchspacing
\\begin{document}

\\textbf{\\LARGE YOUR NAME}\\\\
City, ST \\enspace|\\enspace (555) 555-5555 \\enspace|\\enspace you@example.com

\\vspace{4pt}
\\hrule
\\vspace{8pt}

\\today

\\textbf{%%COMPANY_NAME%%}

Dear Hiring Team,

%%COVER_LETTER_BODY%%

Sincerely,

Your Name

\\end{document}
`;

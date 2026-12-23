import { createClient } from '@supabase/supabase-js';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: tenant, error: tenantErr } = await supabase
      .from('tenants')
      .select('resume_summary, tailoring_notes')
      .single();

    if (tenantErr || !tenant) {
      return new Response(JSON.stringify({ error: 'Unauthorized tenant' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { company, title, description, question } = await req.json();
    if (!question?.trim()) {
      return new Response(JSON.stringify({ error: 'Question is required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const geminiKey = Deno.env.get('GEMINI_API_KEY');
    const prompt = `
      You are helping a job candidate answer a specific application question.
      Write a clear, authentic, first-person response grounded strictly in the candidate's profile.

      Rules:
      - Use plain, natural human phrasing and everyday verbs.
      - Never use em-dashes or corporate buzzwords.
      - Keep the answer focused and concise (120-220 words unless the question asks for a brief response).
      ${tenant.tailoring_notes ? `- Candidate-Specific Style Rule: ${tenant.tailoring_notes}` : ''}

      Candidate Profile:
      ${tenant.resume_summary}

      Role: ${title || ''} at ${company || ''}
      Job Description Context:
      ${String(description || 'Not provided').slice(0, 5000)}

      Application Question:
      ${question.trim()}
    `;

    const geminiHost = ['generativelanguage', 'googleapis', 'com'].join('.');
    const url = `https://${geminiHost}/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${geminiKey}`;
    const reqInit = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
      }),
    };

    let data: any = null;
    for (let attempt = 0; attempt <= 3; attempt++) {
      const res = await fetch(url, reqInit);
      if (res.ok) {
        data = await res.json();
        break;
      }

      const retryable = res.status === 503 || res.status === 429;
      if (!retryable || attempt === 3) {
        const errBody = await res.text();
        throw new Error(`Gemini API failed (${res.status}): ${errBody.slice(0, 200)}`);
      }

      const backoffMs = 2000 * Math.pow(2, attempt) + Math.floor(Math.random() * 800);
      await new Promise((r) => setTimeout(r, backoffMs));
    }

    const answer = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';

    return new Response(JSON.stringify({ answer }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});

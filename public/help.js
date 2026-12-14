import { button, e } from './ui.js';

function geminiSetup(workspace) {
  const status = workspace.configuredModel
    ? `${workspace.providerLabel || 'Model'} is configured with ${workspace.configuredModel}. Test the connection to confirm the key works.`
    : 'The workspace is ready for manual work. Add your Gemini key to enable creative assistance.';
  return `
    <div class="help-callout" aria-label="AI setup status">
      <p>${e(status)}</p>
      ${workspace.configuredModel ? button('check-ai-connection', 'Test AI connection') : ''}
      <p id="help-ai-check" role="status" aria-live="polite"></p>
    </div>
    <ol>
      <li>Open Google AI Studio, choose a project, and create a Gemini API key. <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">Google AI Studio API keys</a></li>
      <li>Open <code>.env</code> in the Faust Pixel folder. Paste the key on the <code>GEMINI_API_KEY</code> line. Keep the key in that local file.</li>
      <li>Restart Faust Pixel. In the terminal running it, press <kbd>Ctrl</kbd> + <kbd>C</kbd>, then run <code>npm start</code> from the application folder.</li>
      <li>Reload this page and select <strong>Test AI connection</strong>. The check sends a short test message with zero project records. Once it succeeds, open any workspace and use <strong>Creative assistant</strong>.</li>
    </ol>
    <p>The starter configuration uses <code>AI_PROVIDER=gemini</code> and <code>GEMINI_MODEL=gemini-3.5-flash-lite</code>. To select another model available to your Google project, change <code>GEMINI_MODEL</code> and restart the app. <a href="https://aistudio.google.com/docs/models" target="_blank" rel="noreferrer">Gemini model catalogue</a></p>
    <p>If you installed from a fresh checkout, copy <code>.env.example</code> to <code>.env</code> first. Find install commands and optional provider settings in the README. <a href="https://github.com/saintheraldfaust/faust-pixel#run-locally" target="_blank" rel="noreferrer">Faust Pixel setup</a></p>`;
}

const sections = [
  ['overview', 'What Faust Pixel solves', `
    <p>A video idea can move through a notebook, browser tabs, a draft, a shot list, and an analytics report. Along the way it’s easy to lose the original question, the evidence for a claim, or the reason you changed direction. Faust Pixel keeps those records together so you can decide what deserves to become a video, develop it, and learn from the published work.</p>
    <dl>
      <dt>Discovery session</dt><dd>A place to explore a blank brief, an observation, or a group of related ideas.</dd>
      <dt>Candidate</dt><dd>A specific premise you can research, compare, revise, reject, or commission.</dd>
      <dt>Project</dt><dd>The workspace for developing a video through its evidence, creative choices, script, shoot, and publication. A commissioned project keeps its candidate and the records behind it.</dd>
      <dt>Record and suggestion</dt><dd>A record is saved work such as a claim, script section, shot or decision. A suggestion is a model proposal you can review and accept, adapt or reject.</dd>
    </dl>
    <p>Start in <a href="#discover">Discover</a> if you’re looking for an idea. Open <a href="#projects">Projects</a> if you already have a premise or draft. You can do both in parallel and return to saved work whenever you need it.</p>`],
  ['gemini', 'Connect Gemini', geminiSetup],
  ['discover', 'Discover, compare and commission', `
    <ol>
      <li>Open <strong>Discover</strong>. Leave the brief blank for open exploration, or describe an observation, topic, practical constraint or question. Pick the pillars to explore, a depth and an approach. Choose <strong>Start session</strong>.</li>
      <li>Under <strong>Ideas</strong>, run <strong>Discover</strong> in Creative assistant. You can also open <strong>Capture an idea</strong> and save a candidate yourself. Each candidate gets its own <strong>Discovery dossier</strong> with any generated audience, narrative, production and research details.</li>
      <li>Use <strong>Idea catalogue</strong> to find saved candidates. Select two or more and choose <strong>Compare selected</strong>. Branch an idea from its candidate page or merge selected ideas from the comparison. Use <strong>Feedback</strong> to save why an idea interests you or why you set it aside.</li>
      <li>Open the candidate’s <strong>Research</strong> tab. Turn a suggested research question into a saved query or add your own. Run the searches that would help you decide. Open <strong>Screening</strong> to record your decision, revise the premise, and select the evidence you reviewed. The assistant can propose a decision for your approval.</li>
      <li>When you’re ready to make the video, open <strong>Premise</strong> and choose <strong>Commission as project</strong>. The project retains the candidate, research, experiments, feedback, and screening history.</li>
    </ol>
    <p>During screening, ask what a viewer will see happen, what could change your mind, and what makes this particular treatment worth making. Postponing or rejecting a premise records an editorial decision you can revisit.</p>`],
  ['projects', 'Set up a project and choose a pillar', `
    <ol>
      <li>Open <strong>Projects</strong>, enter a working title and premise or draft, select a primary pillar and depth, then choose <strong>Create project</strong>.</li>
      <li>In <strong>Premise</strong>, clarify the video’s promise, add supporting pillars if helpful, and write down production constraints. Update <strong>Project stage</strong> as you work and choose <strong>Save details</strong>.</li>
      <li>Open the workspace tab that answers your immediate question. You can write before a shoot is planned, record a source during scripting, or return to the premise after an experiment changes the story.</li>
    </ol>
    <dl>
      <dt>An Idiot Explains</dt><dd>Start with a familiar experience and investigate a surprising mechanism, contradiction, or limit. Its authoritative worksheet informs the relevant AI actions.</dd>
      <dt>Experimental Projects</dt><dd>Develop a concrete undertaking and follow the choices, attempts, and consequences of making it.</dd>
      <dt>Creative Diaries</dt><dd>Shape a story around observed creative work, lived experience, and the details that reveal why it matters.</dd>
      <dt>Personal Essays</dt><dd>Develop an argument or reflection from a personal observation, tension, or question.</dd>
      <dt>Practical Knowledge</dt><dd>Give the viewer a useful method, explanation, or demonstration they can apply.</dd>
    </dl>
    <p>Use <strong>Quick</strong> for a lightweight pass, <strong>Standard</strong> for ordinary development, and <strong>Deep</strong> for investigations that need fuller context. Deep An Idiot Explains discovery and research include the complete worksheet in the model request.</p>`],
  ['assistant', 'Use the Creative assistant', `
    <ol>
      <li>Open the tab containing the work you want help with. In <strong>Creative assistant</strong>, check <strong>Action</strong> and state the decision or output you need in <strong>Direction or question</strong>.</li>
      <li>Expand <strong>Included records</strong> to choose what the assistant should use. Select <strong>Preview context</strong> to see the methodology revisions and records selected for the request.</li>
      <li>Select <strong>Run action</strong>. Review the result and any proposed records in <strong>Suggestion review</strong>. Edit the proposed content before accepting if needed. For a screening proposal, read its decision, evidence and uncertainties before choosing <strong>Apply editorial decision</strong>.</li>
      <li>Use <strong>AI runs</strong> to revisit the result, provider, model and source versions. Select <strong>Cancel run</strong> to stop an in-progress request.</li>
    </ol>
    <p>Specific instructions are easier to review. Try asking, “Which claim here lacks direct evidence? Give me one search query to resolve it.” Running an action sends the chosen records, relevant methodology, and applicable approved memory to your configured provider. Clear <strong>Include in AI context</strong> on a record or disable AI for the whole project in <strong>Premise</strong> when the work should stay local.</p>`],
  ['questions', 'Develop an idea with questions', `
    <ol>
      <li>Open <strong>Questions</strong> on a session, candidate or project. Choose <strong>Add a question</strong>, or run <strong>Questionnaire</strong> and review the assistant’s proposed questions.</li>
      <li>Choose a response format. Use text for a tentative explanation, choices for a decision with clear alternatives, or a comparison or record link when the response needs structure.</li>
      <li>Set a <strong>Branch condition</strong> if a follow-up should appear only after another question is answered or a particular choice is made. Leave an unresolved answer <strong>Undecided</strong>, mark it <strong>Not applicable</strong>, or dismiss it if it no longer helps.</li>
      <li>Save your answer. Return through <strong>Edit answer</strong> when it changes. <strong>Answer history</strong> preserves prior wording, and <strong>Discuss with assistant</strong> opens the saved response for focused review.</li>
    </ol>`],
  ['research', 'Search, verify and record evidence', `
    <ol>
      <li>Open <strong>Research</strong>, enter a query and what you want to verify, then choose <strong>Save search</strong>. Open the saved task and run it. Crossref returns publication metadata. YouTube coverage search uses a separate <code>YOUTUBE_API_KEY</code>. For a quick one-off query, open <strong>Search without saving a task</strong>.</li>
      <li>Open the result and review the actual source. Add sources you already have with <strong>Add a record → Source</strong>. Use <strong>Source text</strong> to save text you’ve accessed, or <strong>Retrieve arXiv HTML</strong> when the paper has an available HTML version. A result marked <strong>Metadata only</strong> is a lead to follow.</li>
      <li>Add a <strong>Claim</strong> record for a statement you might use. Under <strong>Claim evidence</strong>, pick a source with saved text, paste the exact passage, choose how it bears on the claim, and save the link. Include a page, section, or timestamp when available. The link keeps the source revision you used.</li>
      <li>For competing coverage, add or open a <strong>Competitor</strong> record and complete <strong>Coverage review</strong>. Identify the material you examined and what your treatment could contribute. Use the <strong>Competition</strong> action to compare selected records.</li>
      <li>Use <strong>Relationships</strong> on a session or candidate to record connections between ideas. In a project, select the <strong>Relationships</strong> action and include the relevant evidence or questions.</li>
    </ol>
    <p>Give claims the evidence status the current record supports. Linking a passage confirms it exists in that version of the source. Its relevance and strength are editorial judgments.</p>`],
  ['experiments', 'Plan and record an experiment', `
    <ol>
      <li>Open <strong>Experiments</strong> and add an <strong>Experiment</strong> record, or run the <strong>Experiment</strong> action to get a draft plan.</li>
      <li>Write the question, prediction, conditions, what you can change, and what you can measure. For a progress-bar video, use equal wait times and decide whether you’ll measure reported time or just preference.</li>
      <li>Once you’ve run it, add separate <strong>Observation</strong> and <strong>Dataset</strong> records. Link the observations back to the experiment. Record surprising results and limitations alongside the result you expected.</li>
      <li>Use <strong>Export experiment records</strong> for a CSV copy of the saved experiment material.</li>
    </ol>`],
  ['library', 'Study references and reuse techniques', `
    <ol>
      <li>Open <a href="#library">Library</a> and save a reference. Record what you actually studied, the creator or publication, and any notes or tags that will help you find it later.</li>
      <li>Open the reference and use <strong>Reverse outline → Add observation</strong>. Mark openings, reveals, setups, reactions or other beats with a timestamp or page locator. You can use seconds or a timecode such as <code>02:14</code>.</li>
      <li>Save a starter technique from the catalogue, or add your own with a practice exercise and the workflows where it applies. You can link a new technique back to a saved reference.</li>
      <li>Use <strong>Link to workspace</strong> to attach an entry to a project, candidate or session. In a project, open <strong>References and techniques</strong> to see related suggestions. Enable AI context on the entry and its link if you want the model to use it. Each observation has its own context setting.</li>
    </ol>`],
  ['comedy-narrative', 'Build comedy and narrative beats', `
    <ol>
      <li>In <strong>Comedy</strong>, save a comic observation or idea. In <strong>Narrative</strong>, add beats for moments such as an opening, question, complication, reveal or resolution.</li>
      <li>Open each record and fill in <strong>Beat details</strong>. Give it an order, a function, and a reason the audience needs it. Link it to a script section as the draft takes shape.</li>
      <li>Choose <strong>Connect a setup, payoff or callback</strong> to connect an earlier beat with the one that depends on it. In <strong>Running jokes</strong>, group recurring beats and record how the joke varies or escalates.</li>
      <li>Read <strong>Beat diagnostics</strong> for issues such as a payoff ordered before its setup or multiple beats at one position. Use the assistant to explore alternative sequences or ways to make a joke land.</li>
    </ol>`],
  ['script', 'Write and revise a script', `
    <ol>
      <li>Open <strong>Script → Add a record</strong>. Make one script record per section or scene. Type directly in the editor. Text autosaves, and the <strong>Save</strong> button also saves the record’s other fields.</li>
      <li>Use <strong>Scene order and timing</strong> to set the sequence and estimated duration. Open <strong>Reading view</strong> for the script in order, or choose <strong>Export Markdown</strong> to take it elsewhere.</li>
      <li>For a targeted revision, highlight text and choose <strong>Review selected text</strong>. Tell the assistant what should change and choose <strong>Run action</strong>. Inspect the original and editable replacement in <strong>Suggestion review</strong>, then choose <strong>Apply to selected passage</strong> or save the suggestion as a separate record.</li>
      <li>Open <strong>History</strong> on a script section to restore an earlier revision. A proposal becomes stale when its original passage changes. Request a fresh review or keep the proposal as a separate record.</li>
    </ol>`],
  ['production', 'Plan shots, media and timing', `
    <ol>
      <li>In <strong>Production</strong>, add cues, shots, assets and edit notes. In <strong>Shot and timing details</strong>, link the record to a script scene and fill in the setup, framing, props, sound, status and expected timing you need for the shoot.</li>
      <li>Use <strong>Media library</strong> to upload a reference image, preview clip, audio or subtitle file up to 24 MiB. Choose <strong>Reuse an asset</strong> to link an existing upload into the project. For a larger original, save its local file location or URL on an asset record. Record credits and licence details there.</li>
      <li>Open <strong>Storyboard</strong> to see script scenes with linked visual references and shots. Add a shot directly from a scene when you know what it needs.</li>
      <li>Open <strong>Timeline</strong> to edit scene order, start and duration. Use <strong>Filming by setup</strong> to group shots you can capture together. Export the shot list as CSV to use alongside your editing software.</li>
    </ol>`],
  ['packaging', 'Develop titles and thumbnails', `
    <ol>
      <li>Open <strong>Packaging</strong>. Add a title or thumbnail record for each promising option. In the content field, spell out the viewer promise and, for a thumbnail, which title or angle it fits.</li>
      <li>Use the <strong>Packaging</strong> action to explore alternate title and thumbnail concepts. Review them against what the finished piece actually delivers.</li>
      <li>Upload an actual thumbnail image as a production asset when it’s ready. You can select that asset in the publication record.</li>
    </ol>`],
  ['publication', 'Record publication and analytics', `
    <ol>
      <li>Publish through your chosen platform. In <strong>Publication</strong>, add a <strong>Publication</strong> record for each released video or derivative. Save its title and URL, then open <strong>Publication details</strong> to record the platform, date, thumbnail, duration, production hours and techniques you tried.</li>
      <li>In <strong>Audience analytics</strong>, choose <strong>Enter a snapshot</strong> or <strong>Import analytics CSV</strong>. Use the template if you’re assembling your own CSV. Attach the report to the correct publication. Record the reporting window and the date you collected the numbers.</li>
      <li>If you’ve configured a read-only <code>YOUTUBE_ANALYTICS_ACCESS_TOKEN</code>, you can use <strong>Retrieve YouTube Analytics</strong> for a saved YouTube video URL. The app stores the daily rows returned by YouTube.</li>
    </ol>
    <p>A reporting window describes which days of activity the numbers cover. The collection date tells you when you recorded them. Compare videos at similar points after publication and account for different reporting windows.</p>`],
  ['retrospective', 'Review what happened and save lessons', `
    <ol>
      <li>Open <strong>Retrospective</strong> and choose <strong>Add retrospective</strong> under the publication you want to review.</li>
      <li>Rate your own satisfaction, attach relevant reporting snapshots, and answer the reflection prompts that matter. Record what was enjoyable, what changed from the original intention, and what you would try again.</li>
      <li>Read the review with the evidence revisions it saved. Editing the reflection keeps those versions. Select <strong>Use the latest revisions of linked evidence</strong> when you want the review to update to newer records.</li>
      <li>Use <strong>Propose a reusable lesson</strong> or run the <strong>Retrospective</strong> AI action. Review the result in <strong>Knowledge → Creative memory</strong> and set its status to <strong>Approved</strong> only when you want it to guide future requests.</li>
    </ol>`],
  ['knowledge', 'Manage methodology, memory and backups', `
    <ol>
      <li>In <a href="#knowledge">Knowledge</a>, open a methodology to inspect its active revision. For <em>An Idiot Explains</em>, the registry shows the worksheet’s actual sections and which actions use them.</li>
      <li>Edit <strong>Active Markdown</strong> and choose <strong>Approve and activate revision</strong> when the change is ready. Open <strong>Revisions</strong> to inspect older Markdown or reactivate a prior version. Existing AI runs retain the revision they received.</li>
      <li>Use <strong>Creative memory</strong> for reusable taste preferences and lessons. Set the relevant pillar or operation where appropriate. Proposed memories wait for your approval. Retire entries that no longer reflect your preferences.</li>
      <li>Download a JSON backup from <strong>Backup</strong> for records, versions, methodology and media. Restore it into an empty workspace. For a larger workspace, download a SQLite snapshot and follow the restore instructions. <a href="https://github.com/saintheraldfaust/faust-pixel#workspace-backup" target="_blank" rel="noreferrer">Restore a Faust Pixel backup</a></li>
    </ol>`],
  ['troubleshooting', 'Troubleshoot common problems', `
    <dl>
      <dt>The AI button is disabled</dt><dd>Finish <a href="#help/gemini">Gemini setup</a> and restart the app. Check whether AI context is enabled for the project.</dd>
      <dt>The model rejects a key or reaches a quota</dt><dd>Run the connection check and verify the key, Google project, model access and quota in AI Studio. Restart Faust Pixel after changing <code>.env</code>.</dd>
      <dt>A request exceeds the context estimate</dt><dd>Choose fewer records under <strong>Included records</strong>, or use Standard depth. The worksheet sections needed for the operation stay in scope.</dd>
      <dt>A research lead lacks full text</dt><dd>Open the source, add a copy you can access, and link a verified passage to the claim. Use the coverage review to mark which parts of a competing video or reference you actually examined.</dd>
      <dt>A saved proposal is stale</dt><dd>Reopen the underlying candidate, script or review. Request a new proposal after checking what changed. Prior versions remain visible in the relevant history.</dd>
      <dt>The local page is unavailable</dt><dd>Open a terminal in the Faust Pixel folder and run <code>npm start</code>. Use the local address shown in the terminal.</dd>
    </dl>`]
];

export function helpPage(workspace, selected) {
  return `<div class="hero help-hero"><h1>How to use Faust Pixel</h1>
    <p class="intro">A practical guide from the first observation to the lessons you carry into the next video.</p></div>
    <div class="help-layout">
      <nav class="card help-toc" aria-label="Help contents">
        <h2>Contents</h2>
        <ol>${sections.map(([id, title]) => `<li><a href="#help/${id}"${selected === id ? ' aria-current="location"' : ''}>${e(title)}</a></li>`).join('')}</ol>
      </nav>
      <article class="card help-article" aria-label="Faust Pixel user guide">
        ${sections.map(([id, title, content]) => `<section id="help-${id}" aria-labelledby="help-title-${id}">
          <h2 id="help-title-${id}" tabindex="-1">${e(title)}</h2>
          ${typeof content === 'function' ? content(workspace) : content}
        </section>`).join('')}
      </article>
    </div>`;
}

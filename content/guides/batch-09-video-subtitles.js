/**
 * PIXNIVO Guides — Batch 09: AI Video Subtitle Generator (3 Editorial Guides)
 * Tool covered:
 *  - video-subtitle-generator (/video-subtitle-generator)
 */
module.exports = [
  // =========================================================================
  // BLOG 1: How to Add Subtitles to a Video Online for Free
  // =========================================================================
  {
    slug: 'how-to-add-subtitles-to-video-online-free',
    toolId: 'video-subtitle-generator',
    title: 'How to Add Subtitles to a Video Online for Free',
    metaTitle: 'How to Add Subtitles to a Video Online Free | PIXNIVO',
    metaDescription: 'Add accurate subtitles to any video online for free. Generate captions with browser Whisper AI, edit timing, style text, and export SRT, VTT, or MP4.',
    featured: true,
    popular: true,
    publishedDate: '2026-12-24',
    updatedDate: '2026-12-24',
    diagramSteps: ['Upload Video', 'Generate Captions', 'Edit & Style', 'Export SRT or MP4'],
    diagramCaption: 'Adding synchronized captions to a video inside your browser without uploading files to paid servers.',
    intro: 'Watch how people scroll through phones on a bus, in a waiting room, or during a quiet lunch break: most of them have the sound turned completely off. If your video opens with someone talking and there are no captions on screen, viewers swipe past before you finish your first sentence. Typing out every line by hand with timestamps used to eat up an entire afternoon, and most online captioning sites lock downloads behind watermarks or per-minute credits. Running open-source speech recognition right inside your browser solves both problems cleanly.',
    sections: [
      {
        h2: 'Why Captions Matter Even When Your Audio Is Crystal Clear',
        paragraphs: [
          'Subtitles started as an accessibility tool for deaf and hard-of-hearing viewers, and that remains their most important job. Beyond accessibility, captions help anyone watching in a noisy cafe, following a technical tutorial with unfamiliar terms, or listening in a second language where spoken pace moves faster than reading speed.',
          'Captions also protect your message on social platforms. Instagram Reels, TikTok, LinkedIn, and YouTube Shorts all auto-play muted in feeds or preview cards. Readable on-screen text hooks attention in the first two seconds and keeps people watching until the end.'
        ]
      },
      {
        h2: 'How Browser-Based AI Subtitle Generation Works',
        paragraphs: [
          'Traditional captioning sites ask you to upload your full video to their cloud servers, wait in a queue, and pay per minute of transcription. That slows you down on large MP4s and raises obvious privacy questions for client demos, internal training recordings, or personal family clips.',
          'The <a href="/video-subtitle-generator">Pixnivo AI Video Subtitle Generator</a> works differently. It extracts the audio track locally inside your browser, runs open-source OpenAI Whisper models directly on your device via WebGPU or WebAssembly, and generates timestamped subtitle segments without sending your video to any third-party transcription service. On your first visit, the browser caches the compact Whisper weights (~45 MB for Whisper Tiny or ~80 MB for Whisper Base) so later videos start transcribing right away.'
        ]
      },
      {
        h2: 'Step-by-Step: Add Subtitles to Your Video in Pixnivo',
        paragraphs: [
          'You do not need an account or desktop editing software. Here is the exact workflow from raw recording to finished captions.'
        ],
        steps: [
          'Open the <a href="/video-subtitle-generator">AI Video Subtitle Generator</a> and drop your MP4, MOV, WebM, M4V, or MKV file into the upload area.',
          'Leave <strong>Spoken Language</strong> on <strong>Auto-Detect</strong>, or search and pick the exact language spoken in your clip for slightly cleaner punctuation.',
          'Keep <strong>Whisper Tiny</strong> selected for the fastest turnaround, or switch to <strong>Whisper Base</strong> if your recording has background noise or strong regional accents.',
          'Click <strong>Generate Subtitles</strong>. Watch the live progress stages as your browser extracts audio, loads the cached Whisper model, and synchronizes timestamps.',
          'Play the video in the editor preview. Click any subtitle block on the timeline or in the list to fix a misspelled brand name, split a long sentence, or tweak start and end timestamps.',
          'Switch to the <strong>Style</strong> tab to pick one of 8 ready-made templates—like <em>Classic White</em>, <em>Bold Creator</em>, or <em>YouTube Style</em>—or customize font size, background box opacity, outline, and vertical placement.',
          'Open the <strong>Export</strong> tab and either download a separate subtitle file (<strong>SRT, VTT, TXT, ASS</strong>) or click <strong>Render Video With Subtitles</strong> to burn your styled captions permanently into a downloadable MP4.'
        ],
        callout: 'Have a long raw recording with awkward pauses at the start? Trim the extra footage first in <a href="/video-trimmer">Pixnivo Video Trimmer</a> so Whisper only transcribes the parts you plan to keep.'
      },
      {
        h2: 'Soft Subtitles vs. Burned-In Captions: Which Should You Export?',
        paragraphs: [
          'Before exporting, decide how your audience will watch the video. A separate subtitle file (like SRT or VTT) lets viewers toggle captions on or off and lets YouTube index your spoken words for search. Permanently burned-in captions (hardcoded into the MP4 pixels) guarantee that your exact font, color, rounded box, and placement look identical everywhere—especially on Instagram, TikTok, and WhatsApp, where viewers cannot load external SRT files.',
          'For a full side-by-side comparison of SRT, WebVTT, and ASS formats, read our guide on <a href="/guides/srt-vs-vtt-vs-ass-subtitle-formats-explained/">SRT vs VTT vs ASS Subtitles</a>.'
        ]
      },
      {
        h2: 'Quick Habits That Make Captions Easier to Read',
        paragraphs: [
          'Even accurate speech-to-text looks amateurish if giant walls of text block half the screen.'
        ],
        bullets: [
          '<strong>Keep lines concise (35–42 characters max):</strong> Inside the Subtitles tab, open <em>Cleanup, Formatting &amp; Timing Tools</em> and click <strong>Format Lines</strong> to wrap long blocks cleanly into two balanced lines.',
          '<strong>Fix proper nouns and product names:</strong> Use the built-in <strong>Search &amp; Replace</strong> bar to fix a recurring company name or technical term across the entire video in one click.',
          '<strong>Keep captions out of app UI zones:</strong> On vertical Reels or TikTok clips, move vertical position slightly higher than the very bottom so platform captions and like buttons never cover your text.',
          '<strong>Strip stray filler words:</strong> One click on <strong>Remove Fillers</strong> clears distracting "um" and "uh" pauses without changing your timing.'
        ]
      }
    ],
    mistakes: [
      {
        mistake: 'Skipping a quick proofread on names, numbers, and acronyms',
        fix: 'Speech models occasionally misspell brand names or homophones. Scan the subtitle list once—it takes thirty seconds and prevents embarrassing typos.'
      },
      {
        mistake: 'Using thin white text with no outline or backdrop over bright footage',
        fix: 'Add either a semi-transparent dark background box (60%–75% opacity) or a 2–3 px dark outline so every letter stays legible against white walls and skies.'
      },
      {
        mistake: 'Burning captions into a low-resolution copy of your video',
        fix: 'Always add subtitles to your clean original file first. If you need a smaller file afterward for chat or email, run the finished MP4 through <a href="/video-compressor">Pixnivo Video Compressor</a>.'
      }
    ],
    faqs: [
      {
        q: 'Is Pixnivo AI Video Subtitle Generator really free with no watermarks?',
        a: 'Yes. Because open-source Whisper models run directly in your browser rather than on paid cloud transcription APIs, there are no per-minute charges, sign-up walls, or watermarks.'
      },
      {
        q: 'What happens if I upload a video that has no spoken audio?',
        a: 'Pixnivo checks the audio signal before running Whisper. If the track is silent, it warns you honestly instead of inventing fake captions, and you can still add manual subtitles with + Add Subtitle.'
      },
      {
        q: 'Does burned-in MP4 export keep my original audio?',
        a: 'Yes. The MP4 burn-in engine copies your original audio stream directly without re-encoding so voice quality and lip-sync remain intact.'
      },
      {
        q: 'Can I edit timestamps if a subtitle appears half a second early?',
        a: 'Yes. You can adjust any individual cue start or end time directly in the list, or shift every subtitle together by -250ms or +250ms in one click.'
      }
    ],
    conclusion: 'Adding clean, readable captions no longer requires paid subscriptions or tedious manual typing. Generate your draft with on-device Whisper AI, polish any names or line breaks, style it to fit your video, and export either an SRT/VTT file or a ready-to-post MP4. Ready to caption your clip? Open <a href="/video-subtitle-generator">Pixnivo AI Video Subtitle Generator</a> and get started in seconds.'
  },

  // =========================================================================
  // BLOG 2: SRT vs VTT vs ASS Subtitles: Which Format Should You Use?
  // =========================================================================
  {
    slug: 'srt-vs-vtt-vs-ass-subtitle-formats-explained',
    toolId: 'video-subtitle-generator',
    title: 'SRT vs VTT vs ASS Subtitles: Which Format Should You Use?',
    metaTitle: 'SRT vs VTT vs ASS Subtitles Explained | PIXNIVO',
    metaDescription: 'Compare SRT, WebVTT (VTT), ASS/SSA, TXT, and burned-in MP4 subtitles. Learn which caption format fits YouTube, websites, editors, and social apps.',
    featured: false,
    popular: true,
    publishedDate: '2026-12-24',
    updatedDate: '2026-12-24',
    diagramSteps: ['Generate Captions', 'Pick Target Platform', 'Choose SRT/VTT/ASS', 'Export Clean File'],
    diagramCaption: 'Choosing the right subtitle format for YouTube, web players, editing suites, or burned-in social videos.',
    intro: 'Once you generate subtitles for a video, the export menu hands you four or five acronyms—SRT, VTT, ASS, TXT, plus burned-in MP4. They all hold the same spoken words and timestamps, yet picking the wrong one can break web playback, strip away your custom styling, or fail to upload to a video platform. Here is a plain-English breakdown of what each format actually does and when to choose it.',
    sections: [
      {
        h2: 'Side-by-Side Comparison of Subtitle Formats',
        paragraphs: [
          'Every subtitle format trades simplicity against styling control. This table covers the five export options available in the <a href="/video-subtitle-generator">Pixnivo AI Video Subtitle Generator</a>.'
        ],
        table: {
          headers: ['Format', 'Styling Support', 'Where It Works Best', 'Main Limitation'],
          rows: [
            ['SRT (.srt)', 'Plain text (minimal tags)', 'YouTube, Vimeo, LinkedIn, Premiere Pro, CapCut, VLC', 'No reliable custom fonts, boxes, or exact placement'],
            ['WebVTT (.vtt)', 'Basic CSS styling & cue positioning', 'HTML5 web video players, LMS courses, websites', 'Not accepted by some older desktop TV players'],
            ['ASS / SSA (.ass)', 'Full fonts, colors, outlines, box styles & alignment', 'Fansubs, anime, VLC, FFmpeg, desktop NLE workflows', 'Most social platforms do not accept raw .ass uploads'],
            ['TXT (.txt)', 'None (plain transcript)', 'Blog posts, meeting notes, show notes, scripts', 'Not a playable caption track for video players'],
            ['Burned-In MP4', '100% pixel-exact match to your design', 'Instagram Reels, TikTok, WhatsApp, X, Shorts', 'Captions cannot be toggled off by the viewer']
          ]
        }
      },
      {
        h2: 'SRT (SubRip): The Universal Everyday Workhorse',
        paragraphs: [
          'If you are unsure which subtitle file to download, pick SRT. Invented decades ago for SubRip, an SRT file is nothing more than a numbered list of cues, each with a start and end timestamp separated by an arrow (<code>00:00:01,200 --> 00:00:04,500</code>) followed by one or two lines of plain text.',
          'Because SRT is dead simple, virtually every platform accepts it: YouTube Studio, Facebook, LinkedIn, Vimeo, VLC, DaVinci Resolve, Premiere Pro, and Final Cut Pro. The trade-off is visual control—each player renders SRT in its own default font and position, ignoring custom colors or rounded background boxes.'
        ]
      },
      {
        h2: 'WebVTT (.vtt): Built Specifically for Web Browsers',
        paragraphs: [
          'WebVTT looks nearly identical to SRT except for two details: it starts with a <code>WEBVTT</code> header on line one, and it uses a decimal dot instead of a comma for milliseconds (<code>00:00:01.200 --> 00:00:04.500</code>).',
          'If you embed videos on your own website with the HTML5 <code>&lt;track&gt;</code> tag, host online courses, or publish to modern streaming players, WebVTT is the native standard. Browsers refuse to load raw SRT files inside HTML5 <code>&lt;video&gt;</code> elements, whereas VTT loads natively and supports CSS styling via <code>::cue</code>.'
        ]
      },
      {
        h2: 'ASS / SSA (.ass): Styled Subtitles for Advanced Players',
        paragraphs: [
          'Advanced SubStation Alpha (ASS) stores a full style header at the top of the file—font name, size, primary text color, outline thickness, background box opacity, bold/italic flags, and screen alignment—before listing every timed dialogue line.',
          'When you style captions inside <a href="/video-subtitle-generator">Pixnivo AI Video Subtitle Generator</a> and export ASS, your visual choices travel inside the subtitle file itself. Desktop players like VLC, mpv, and PotPlayer render those styles cleanly without re-encoding the video.'
        ]
      },
      {
        h2: 'When Permanently Burned-In MP4 Captions Beat External Files',
        paragraphs: [
          'Short-form platforms like Instagram Reels, TikTok, and WhatsApp do not let you attach an SRT or VTT sidecar file. Even on platforms that support closed captions, many creators want bold branded subtitles—yellow creator text with a thick black outline, or a high-contrast pill badge—that look identical on every iPhone and Android screen.',
          'Exporting a burned-in MP4 from Pixnivo renders each styled subtitle cue via HTML5 Canvas2D (which handles right-to-left scripts like Urdu and Arabic as well as Chinese, Japanese, Korean, and Hindi cleanly) and composites them directly onto your video while keeping your original audio untouched.'
        ]
      },
      {
        h2: 'How to Export Any Format in One Click',
        paragraphs: [
          'You do not need separate converters to switch between formats. After generating or editing your captions in <a href="/video-subtitle-generator">Pixnivo AI Video Subtitle Generator</a>, open the <strong>Export</strong> tab: you can download SRT, VTT, TXT, and ASS instantaneously from the same session—and render a burned-in MP4 whenever you need hardcoded captions.'
        ]
      }
    ],
    mistakes: [
      {
        mistake: 'Uploading an SRT file to an HTML5 <track> element on a website',
        fix: 'Browsers expect WebVTT (.vtt) with the WEBVTT header. Download VTT from Pixnivo for any website video player.'
      },
      {
        mistake: 'Opening an SRT file in a word processor and saving it as .docx or RTF',
        fix: 'Subtitle files must remain plain UTF-8 text. Always edit captions inside a subtitle editor or plain-text editor so timestamps stay valid.'
      },
      {
        mistake: 'Expecting YouTube or LinkedIn to preserve custom ASS box styling',
        fix: 'Upload SRT for toggleable closed captions on YouTube/LinkedIn, or export a burned-in MP4 when exact branded typography is essential.'
      }
    ],
    faqs: [
      {
        q: 'Which subtitle format is best for YouTube?',
        a: 'SRT (.srt) or VTT (.vtt) both work great on YouTube Studio. SRT is the most common choice, and uploading it lets YouTube index your spoken dialogue for search while viewers can toggle captions on or off.'
      },
      {
        q: 'Can I download multiple subtitle formats from the same video in Pixnivo?',
        a: 'Yes. Once your subtitles are ready, you can download SRT, VTT, TXT, and ASS one after another with zero extra transcription time.'
      },
      {
        q: 'Does SRT support Urdu, Arabic, Hindi, and Chinese characters?',
        a: 'Yes. Pixnivo exports all SRT, VTT, TXT, and ASS files in UTF-8 encoding so non-Latin and right-to-left scripts display accurately.'
      },
      {
        q: 'What is TXT export useful for?',
        a: 'Plain TXT gives you a clean timestamped transcript ready to paste into blog posts, podcast show notes, YouTube descriptions, or meeting summaries.'
      }
    ],
    conclusion: 'Pick SRT for YouTube and editing suites, VTT for websites and HTML5 players, ASS when you want styled soft captions in VLC, TXT for written transcripts, and burned-in MP4 for Instagram, TikTok, and WhatsApp. Generate and export every format free inside <a href="/video-subtitle-generator">Pixnivo AI Video Subtitle Generator</a>.'
  },

  // =========================================================================
  // BLOG 3: How to Generate and Translate Video Subtitles Into Any Language
  // =========================================================================
  {
    slug: 'how-to-generate-and-translate-video-subtitles',
    toolId: 'video-subtitle-generator',
    title: 'How to Generate and Translate Video Subtitles Into Any Language',
    metaTitle: 'Generate & Translate Video Subtitles Free | PIXNIVO',
    metaDescription: 'Generate video subtitles with AI and translate captions into 20+ languages while keeping exact timestamps. Free browser workflow with SRT, VTT, and MP4.',
    featured: false,
    popular: true,
    publishedDate: '2026-12-24',
    updatedDate: '2026-12-24',
    diagramSteps: ['Transcribe Speech', 'Verify Original Text', 'Translate Captions', 'Export Multi-Language'],
    diagramCaption: 'Turning one recorded video into synchronized multi-language subtitles without re-recording audio.',
    intro: 'Recording a tutorial, product walkthrough, or interview once is hard enough—re-recording it in Spanish, Arabic, Urdu, Hindi, and French is out of the question for most solo creators and small teams. Translated subtitles unlock international viewers in minutes while keeping your original voice, tone, and video edits intact. The trick is keeping every translated line synchronized to the exact timestamps of the original speech.',
    sections: [
      {
        h2: 'Why Multilingual Subtitles Outperform Auto-Captions Alone',
        paragraphs: [
          'Built-in platform auto-captions frequently mangle technical names and struggle when speakers switch languages or speak with regional accents. When those garbled auto-captions get auto-translated into a second language, the meaning falls apart completely.',
          'Cleaning up the original transcript first—fixing names, punctuation, and sentence breaks—gives translation a clean sentence to work with. The resulting Spanish, Urdu, Arabic, German, or Hindi subtitles read naturally and stay timed cleanly to what is happening on screen.'
        ]
      },
      {
        h2: 'Languages Supported by Open-Source Whisper in Pixnivo',
        paragraphs: [
          'Pixnivo uses multilingual OpenAI Whisper models running locally inside your browser. You can transcribe spoken audio automatically (or pick your language manually) across 20+ widely used languages—including <strong>English, Urdu, Arabic, Spanish, French, German, Portuguese, Hindi, Turkish, Chinese, Japanese, Korean, Italian, Russian, Indonesian, Bengali, Dutch, Polish, Vietnamese, Thai, and Persian</strong>—and then translate those timed segments into another target language.'
        ]
      },
      {
        h2: 'Step-by-Step: Transcribe and Translate Subtitles While Keeping Sync',
        paragraphs: [
          'Follow this sequence inside <a href="/video-subtitle-generator">Pixnivo AI Video Subtitle Generator</a> so your original captions stay safely backed up while you create translated versions.'
        ],
        steps: [
          'Upload your video to <a href="/video-subtitle-generator">Pixnivo AI Video Subtitle Generator</a> and click <strong>Generate Subtitles</strong> using Auto-Detect or the spoken language.',
          'Review the original captions in the <strong>Subtitles</strong> tab first. Fix any misspelled names or run <strong>Auto-Capitalize</strong> and <strong>Fix Punctuation</strong> under Cleanup Tools.',
          'Download your original-language <strong>SRT</strong> or <strong>VTT</strong> file from the <strong>Export</strong> tab so you have the clean source track saved.',
          'Switch to the <strong>Translate</strong> tab, pick your <strong>Source Language</strong> (or Auto-Detect) and your <strong>Target Language</strong>, and click <strong>Translate All Subtitles</strong>.',
          'Pixnivo translates every cue while keeping the exact start/end timestamps and cue order untouched—and keeps a one-click <strong>Revert to Original</strong> backup in case you want to translate into a third language next.',
          'Skim the translated lines in the editor to tighten any phrase that grew longer in the new language, then export the translated SRT/VTT file or burn the translated captions directly into a localized MP4.'
        ],
        callout: 'Creating subtitles for three languages? Export Spanish first, click <strong>Revert to Original</strong>, then translate the clean original source into Arabic or French—never translate a translation.'
      },
      {
        h2: 'Handling Text Expansion and Reading Speed Across Languages',
        paragraphs: [
          'Different languages take up different amounts of screen space. A short five-word English phrase often expands by 20% to 35% when translated into Spanish, German, or French, whereas Chinese or Japanese captions tend to be much more compact. If a translated line stretches too wide, it wraps awkwardly into three or four rows and blocks the speaker’s face.',
          'After translating, open <strong>Cleanup, Formatting &amp; Timing Tools</strong> inside the Subtitles tab and click <strong>Format Lines</strong> (42 characters per line, 2 lines max), or slightly reduce font size by 2–3 px in the <strong>Style</strong> tab so every translated frame looks balanced. For right-to-left scripts like Urdu, Arabic, and Persian, Pixnivo’s HTML5 Canvas burn-in renderer preserves natural RTL shaping in both the live preview and exported MP4.'
        ]
      },
      {
        h2: 'Practical Workflow for YouTube, Courses, and Social Clips',
        paragraphs: [
          'On YouTube, you can upload multiple translated SRT files to a single video inside YouTube Studio so viewers in different countries automatically see captions in their native language without splitting your views across duplicate uploads. For Instagram Reels, TikTok, or WhatsApp announcements aimed at a specific regional audience, export a burned-in MP4 with your translated captions—and if you need a compact file for mobile sharing, pair it with <a href="/video-compressor">Pixnivo Video Compressor</a>.'
        ]
      }
    ],
    mistakes: [
      {
        mistake: 'Translating messy, unpunctuated raw speech recognition output',
        fix: 'Fix punctuation and proper nouns in the original language first. Clean source sentences produce dramatically better translations.'
      },
      {
        mistake: 'Translating from Language A to Language B, then translating Language B to Language C',
        fix: 'Always click Revert to Original in Pixnivo before generating each new language so errors never compound across languages.'
      },
      {
        mistake: 'Ignoring line length after translating into German, Spanish, or French',
        fix: 'Check the preview on a long sentence and run Format Lines (max 2 lines) so translated captions stay readable at normal playback speed.'
      }
    ],
    faqs: [
      {
        q: 'Does translating subtitles change my timestamps?',
        a: 'No. Pixnivo preserves every cue’s original start time, end time, and sequence while translating only the text content.'
      },
      {
        q: 'Will translating overwrite my original subtitles?',
        a: 'Pixnivo automatically backs up your original subtitles before translating, so you can restore them with a single click on Revert to Original.'
      },
      {
        q: 'Can I burn Urdu, Arabic, or Hindi translated subtitles into an MP4 video?',
        a: 'Yes. Because Pixnivo renders subtitle overlays via HTML5 Canvas2D before burning them into the MP4, right-to-left and non-Latin Unicode scripts render cleanly.'
      },
      {
        q: 'Do I need a paid translation API key?',
        a: 'No. Both Whisper speech recognition and subtitle translation are free for Pixnivo visitors with no API keys or account sign-up.'
      }
    ],
    conclusion: 'One well-recorded video can serve audiences in dozens of languages when you pair accurate on-device transcription with clean, timestamp-locked translation. Polish the source transcript once, translate cleanly, and export separate SRT/VTT tracks or localized MP4s in minutes with <a href="/video-subtitle-generator">Pixnivo AI Video Subtitle Generator</a>.'
  }
];

/* ============================================================
   ai.js — AttendIQ AI Assistant (v2)
   Smart built-in parser, Gemini App integration,
   Google Lens flow, optional API fallback
   ============================================================ */

var AttendIQ = window.AttendIQ || {};

AttendIQ.ai = (function() {
  var chatHistory = [];
  var isOpen = false;
  var isProcessing = false;

  /* ==== GEMINI API (optional) ==== */
  var GEMINI_MODELS = [
    'gemini-2.0-flash-lite',
    'gemini-2.0-flash',
    'gemini-1.5-flash'
  ];
  var API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models/';

  function getApiKey() {
    return AttendIQ.data.getGeminiKey();
  }

  async function callGemini(prompt, imageBase64, mimeType) {
    var apiKey = getApiKey();
    if (!apiKey) return null;

    var parts = [{ text: prompt }];
    if (imageBase64) {
      parts.push({ inline_data: { mime_type: mimeType || 'image/jpeg', data: imageBase64 } });
    }

    // Try models in order (cheapest first)
    for (var m = 0; m < GEMINI_MODELS.length; m++) {
      var url = API_BASE + GEMINI_MODELS[m] + ':generateContent?key=' + apiKey;
      try {
        var resp = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: parts }],
            generationConfig: { temperature: 0.5, maxOutputTokens: 1024 }
          })
        });

        if (resp.status === 429) {
          console.log('Quota exceeded for ' + GEMINI_MODELS[m] + ', trying next...');
          continue; // Try next model
        }

        if (!resp.ok) {
          var errData = await resp.json().catch(function() { return {}; });
          var errMsg = errData.error ? errData.error.message : 'API error ' + resp.status;
          if (errMsg.includes('quota') || errMsg.includes('limit')) continue;
          throw new Error(errMsg);
        }

        var data = await resp.json();
        if (data.candidates && data.candidates[0] && data.candidates[0].content) {
          return data.candidates[0].content.parts[0].text;
        }
        return null;
      } catch(err) {
        if (m === GEMINI_MODELS.length - 1) throw err;
        continue;
      }
    }
    throw new Error('All models quota exceeded. Use the Gemini App method instead!');
  }

  /* ============================================================
     SMART BUILT-IN PARSER (No API needed!)
     Handles: cancellations, holidays, reschedules, extras,
     assignments, date parsing, subject matching
     ============================================================ */

  // ---- Date parser ----
  function parseDate(text) {
    var today = new Date();
    var lower = text.toLowerCase();

    // Relative dates
    if (lower.match(/\btoday\b/)) return fmt(today);
    if (lower.match(/\btomorrow\b|\btmlw\b|\btmrw\b|kal\b/)) {
      var t = new Date(today); t.setDate(t.getDate() + 1); return fmt(t);
    }
    if (lower.match(/\byesterday\b/)) {
      var y = new Date(today); y.setDate(y.getDate() - 1); return fmt(y);
    }
    if (lower.match(/\bday after tomorrow\b|parso\b/)) {
      var d = new Date(today); d.setDate(d.getDate() + 2); return fmt(d);
    }

    // "next Monday", "this Friday" etc
    var dayMatch = lower.match(/\b(?:next|this|coming)\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/);
    if (dayMatch) {
      var targetDay = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'].indexOf(dayMatch[1]);
      var dt = new Date(today);
      var diff = (targetDay - dt.getDay() + 7) % 7;
      if (diff === 0) diff = 7;
      dt.setDate(dt.getDate() + diff);
      return fmt(dt);
    }

    // Just day name "Monday", "friday" etc (assume next occurrence)
    var justDay = lower.match(/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/);
    if (justDay) {
      var target = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'].indexOf(justDay[1]);
      var dd = new Date(today);
      var delta = (target - dd.getDay() + 7) % 7;
      if (delta === 0) delta = 7;
      dd.setDate(dd.getDate() + delta);
      return fmt(dd);
    }

    // DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY
    var dmy = text.match(/(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})/);
    if (dmy) {
      var year = dmy[3].length === 2 ? '20' + dmy[3] : dmy[3];
      return year + '-' + dmy[2].padStart(2,'0') + '-' + dmy[1].padStart(2,'0');
    }

    // DD/MM (no year)
    var dm = text.match(/(\d{1,2})[\/\-\.](\d{1,2})(?!\d)/);
    if (dm) {
      return today.getFullYear() + '-' + dm[2].padStart(2,'0') + '-' + dm[1].padStart(2,'0');
    }

    // "15th August", "3 July", "Aug 15"
    var months = { jan:1, january:1, feb:2, february:2, mar:3, march:3, apr:4, april:4,
      may:5, jun:6, june:6, jul:7, july:7, aug:8, august:8, sep:9, september:9, sept:9,
      oct:10, october:10, nov:11, november:11, dec:12, december:12 };

    var mdMatch = text.match(/(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)/i);
    if (mdMatch) {
      var mon = months[mdMatch[2].toLowerCase().substr(0,3)];
      return today.getFullYear() + '-' + String(mon).padStart(2,'0') + '-' + mdMatch[1].padStart(2,'0');
    }

    var dmMatch = text.match(/(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?/i);
    if (dmMatch) {
      var mon2 = months[dmMatch[1].toLowerCase().substr(0,3)];
      return today.getFullYear() + '-' + String(mon2).padStart(2,'0') + '-' + dmMatch[2].padStart(2,'0');
    }

    // YYYY-MM-DD (already formatted)
    var iso = text.match(/(\d{4}-\d{2}-\d{2})/);
    if (iso) return iso[1];

    return fmt(today); // Default to today
  }

  function parseDateRange(text) {
    var dates = [];
    // "20th to 25th October"
    var rangeMatch = text.match(/(\d{1,2})(?:st|nd|rd|th)?\s*(?:to|-|till|until)\s*(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)/i);
    if (rangeMatch) {
      var months = { jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12 };
      var m = months[rangeMatch[3].toLowerCase().substr(0,3)];
      var yr = new Date().getFullYear();
      return {
        start: yr + '-' + String(m).padStart(2,'0') + '-' + rangeMatch[1].padStart(2,'0'),
        end: yr + '-' + String(m).padStart(2,'0') + '-' + rangeMatch[2].padStart(2,'0')
      };
    }

    // "from 15/08 to 20/08"
    var rangeMatch2 = text.match(/(\d{1,2}[\/\-\.]\d{1,2}(?:[\/\-\.]\d{2,4})?)\s*(?:to|-|till|until)\s*(\d{1,2}[\/\-\.]\d{1,2}(?:[\/\-\.]\d{2,4})?)/);
    if (rangeMatch2) {
      return { start: parseDate(rangeMatch2[1]), end: parseDate(rangeMatch2[2]) };
    }

    var single = parseDate(text);
    return { start: single, end: single };
  }

  function parseTime(text) {
    // "2pm", "14:00", "2:30 PM", "at 10 am"
    var timeMatch = text.match(/(\d{1,2}):(\d{2})\s*(am|pm)?/i);
    if (timeMatch) {
      var h = parseInt(timeMatch[1]);
      if (timeMatch[3] && timeMatch[3].toLowerCase() === 'pm' && h < 12) h += 12;
      if (timeMatch[3] && timeMatch[3].toLowerCase() === 'am' && h === 12) h = 0;
      return String(h).padStart(2,'0') + ':' + timeMatch[2];
    }
    var simpleTime = text.match(/(\d{1,2})\s*(am|pm)/i);
    if (simpleTime) {
      var hr = parseInt(simpleTime[1]);
      if (simpleTime[2].toLowerCase() === 'pm' && hr < 12) hr += 12;
      if (simpleTime[2].toLowerCase() === 'am' && hr === 12) hr = 0;
      return String(hr).padStart(2,'0') + ':00';
    }
    return null;
  }

  // ---- Subject matcher (fuzzy) ----
  function matchSubject(text) {
    if (!text) return null;
    var subjects = AttendIQ.data.getSubjects();
    var lower = text.toLowerCase();

    // Exact name/code match
    var exact = subjects.find(function(s) {
      return s.name.toLowerCase() === lower || s.code.toLowerCase() === lower;
    });
    if (exact) return exact;

    // Partial match
    var partial = subjects.find(function(s) {
      return lower.includes(s.name.toLowerCase()) || s.name.toLowerCase().includes(lower) ||
             (s.code && (lower.includes(s.code.toLowerCase()) || s.code.toLowerCase().includes(lower)));
    });
    if (partial) return partial;

    // Common abbreviations
    var abbrevs = {
      'math': 'mathematics', 'maths': 'mathematics', 'phy': 'physics', 'phys': 'physics',
      'chem': 'chemistry', 'eng': 'english', 'dsa': 'data structures', 'ds': 'data structures',
      'eco': 'economics', 'econ': 'economics', 'bio': 'biology', 'cs': 'computer science',
      'elec': 'electronics', 'ele': 'electronics', 'mech': 'mechanics', 'evs': 'environmental',
      'ml': 'machine learning', 'ai': 'artificial intelligence', 'dbms': 'database',
      'os': 'operating system', 'cn': 'computer network', 'oops': 'object oriented',
      'dsa': 'data structure', 'toc': 'theory of computation', 'coa': 'computer organization'
    };

    for (var abbr in abbrevs) {
      if (lower.includes(abbr)) {
        var expanded = abbrevs[abbr];
        var found = subjects.find(function(s) {
          return s.name.toLowerCase().includes(expanded);
        });
        if (found) return found;
      }
    }

    // Check if any subject name word appears in the text
    for (var i = 0; i < subjects.length; i++) {
      var words = subjects[i].name.toLowerCase().split(/\s+/);
      for (var w = 0; w < words.length; w++) {
        if (words[w].length > 3 && lower.includes(words[w])) return subjects[i];
      }
    }

    return null;
  }

  function findSubjectInText(text) {
    var subjects = AttendIQ.data.getSubjects();
    var lower = text.toLowerCase();
    for (var i = 0; i < subjects.length; i++) {
      if (lower.includes(subjects[i].name.toLowerCase())) return subjects[i];
      if (subjects[i].code && lower.includes(subjects[i].code.toLowerCase())) return subjects[i];
    }
    return matchSubject(text);
  }

  // ---- Smart Message Parser ----
  function smartParse(text) {
    var lower = text.toLowerCase().trim();
    var actions = [];
    var date = parseDate(text);
    var dateRange = parseDateRange(text);
    var time = parseTime(text);
    var subject = findSubjectInText(text);

    // Split into multiple sentences/lines for multi-action detection
    var lines = text.split(/[.\n;]+/).filter(function(l) { return l.trim().length > 5; });
    if (lines.length <= 1) lines = [text];

    lines.forEach(function(line) {
      var lineLower = line.toLowerCase().trim();
      var lineSubject = findSubjectInText(line) || subject;
      var lineDate = parseDate(line);
      var lineTime = parseTime(line);
      var lineDateRange = parseDateRange(line);

      // ---- CANCELLATION ----
      if (lineLower.match(/\bcancel(?:led|ed)?\b|\bno\s+class\b|\bwon'?t\s+(?:be\s+)?(?:held|taken|there)\b|\bclass\s+(?:is\s+)?off\b|\bsuspended\b|\bnot\s+(?:be\s+)?(?:held|taken|conducted)\b|\bclass\s+called\s+off\b|\bfree\s+period\b/)) {
        actions.push({
          type: 'cancellation',
          subject: lineSubject ? lineSubject.name : null,
          subjectId: lineSubject ? lineSubject.id : null,
          date: lineDate,
          time: lineTime,
          title: (lineSubject ? lineSubject.name : 'Class') + ' cancelled',
          details: line.trim()
        });
        return;
      }

      // ---- HOLIDAY ----
      if (lineLower.match(/\bholiday\b|\bclosed\b|\boff\s+day\b|\bleave\b|\bno\s+college\b|\binstitute\s+closed\b|\bcollege\s+(?:is\s+)?closed\b|\bdeclared\s+holiday\b|\bshut\b|\bchutti\b|\bband\b/)) {
        actions.push({
          type: 'holiday',
          subject: null,
          date: lineDateRange.start,
          endDate: lineDateRange.end,
          title: line.trim().substring(0, 60) || 'Holiday',
          details: line.trim()
        });
        return;
      }

      // ---- RESCHEDULE ----
      if (lineLower.match(/\breschedule[ds]?\b|\bshifted?\b|\bmoved?\s+to\b|\bpostpone[ds]?\b|\bprepone[ds]?\b|\bchanged?\s+to\b/)) {
        actions.push({
          type: 'reschedule',
          subject: lineSubject ? lineSubject.name : null,
          subjectId: lineSubject ? lineSubject.id : null,
          date: lineDate,
          time: lineTime,
          title: (lineSubject ? lineSubject.name : 'Class') + ' rescheduled',
          details: line.trim()
        });
        return;
      }

      // ---- EXTRA CLASS ----
      if (lineLower.match(/\bextra\s+class\b|\badditional\s+class\b|\bspecial\s+class\b|\bmakeup\s+class\b|\bextra\s+lecture\b|\bremedy\b|\bextra\b.*\bclass\b/)) {
        actions.push({
          type: 'extra_class',
          subject: lineSubject ? lineSubject.name : null,
          subjectId: lineSubject ? lineSubject.id : null,
          date: lineDate,
          time: lineTime,
          title: 'Extra ' + (lineSubject ? lineSubject.name : 'class'),
          details: line.trim()
        });
        return;
      }

      // ---- ASSIGNMENT ----
      if (lineLower.match(/\bassignment\b|\bsubmit\b|\bsubmission\b|\bhomework\b|\breport\b|\bproject\s+due\b|\bdue\s+date\b|\bdeadline\b|\bpresentation\b|\bviva\b/)) {
        actions.push({
          type: 'assignment',
          subject: lineSubject ? lineSubject.name : null,
          subjectId: lineSubject ? lineSubject.id : null,
          date: lineDate,
          time: lineTime,
          title: line.trim().substring(0, 60) || 'Assignment',
          details: line.trim()
        });
        return;
      }

      // ---- EXAM ----
      if (lineLower.match(/\bexam\b|\btest\b|\bquiz\b|\bmid\s*sem\b|\bend\s*sem\b|\binternal\b|\bcia\b|\bcat\b/)) {
        actions.push({
          type: 'assignment',
          subject: lineSubject ? lineSubject.name : null,
          subjectId: lineSubject ? lineSubject.id : null,
          date: lineDate,
          time: lineTime,
          title: '📋 ' + line.trim().substring(0, 60),
          details: line.trim(),
          priority: 'high'
        });
        return;
      }
    });

    // If nothing detected from line-by-line, try the full text
    if (actions.length === 0 && lower.length > 5) {
      // Generic cancellation patterns (WhatsApp style)
      if (lower.match(/no|nahi|nhi/) && subject) {
        actions.push({
          type: 'cancellation',
          subject: subject.name,
          subjectId: subject.id,
          date: date,
          title: subject.name + ' cancelled (interpreted)',
          details: text
        });
      }
    }

    return {
      summary: actions.length > 0 ? 'Found ' + actions.length + ' item(s)' : 'Could not detect specific actions',
      actions: actions
    };
  }

  // ---- Structured JSON paste (from Gemini app) ----
  function parseStructuredInput(text) {
    // Try to parse as JSON directly
    try {
      var cleaned = text.replace(/```json\s*/g, '').replace(/```\s*/g, '').trim();
      var parsed = JSON.parse(cleaned);
      if (parsed.actions && Array.isArray(parsed.actions)) {
        // Match subjects
        parsed.actions.forEach(function(action) {
          if (action.subject) {
            var sub = matchSubject(action.subject);
            if (sub) {
              action.subjectId = sub.id;
              action.subject = sub.name;
            }
          }
        });
        return parsed;
      }
    } catch(e) { /* Not JSON, fall through */ }
    return null;
  }

  /* ============================================================
     GEMINI APP INTEGRATION
     Generate a prompt for the user to copy-paste into Gemini app
     ============================================================ */
  function getGeminiPrompt() {
    var subjects = AttendIQ.data.getSubjects();
    var subjectNames = subjects.map(function(s) { return s.name + ' (' + s.code + ')'; }).join(', ');
    var today = AttendIQ.utils.formatDate(new Date());

    return 'I\'m using AttendIQ attendance tracker. Analyze this college notice and return ONLY valid JSON:\n\n' +
      '{"summary":"one line summary","actions":[{"type":"holiday/cancellation/reschedule/extra_class/assignment","subject":"subject name or null","date":"YYYY-MM-DD","endDate":"YYYY-MM-DD or null","time":"HH:MM or null","title":"short desc"}]}\n\n' +
      'My subjects: ' + subjectNames + '\nToday: ' + today + '\n\nNotice:\n';
  }

  /* ============================================================
     CHAT — FALLBACK ENGINE (Smart, no API needed)
     ============================================================ */
  function fallbackChat(message) {
    var msg = message.toLowerCase().trim();
    var subjects = AttendIQ.data.getSubjects();
    var profile = AttendIQ.data.getProfile();
    var threshold = profile.threshold || 75;
    var today = AttendIQ.utils.formatDate(new Date());

    // ---- Specific subject query ----
    var queriedSubject = findSubjectInText(message);

    // "Can I skip [subject]?"
    if (msg.match(/can\s+i\s+(?:skip|bunk|miss|leave)/) && queriedSubject) {
      var pct = AttendIQ.schedule.getAttendancePercentage(queriedSubject.id);
      var canSkip = AttendIQ.schedule.getCanSkip(queriedSubject.id, threshold);
      var projected = AttendIQ.schedule.getProjectedPercentage(queriedSubject.id, 1);
      if (canSkip > 0) {
        return '✅ **Yes, you can skip ' + queriedSubject.name + '!**\n\n' +
          'Current: **' + pct.toFixed(1) + '%**\n' +
          'After skipping 1: **' + projected.toFixed(1) + '%**\n' +
          'Total safe skips left: **' + canSkip + '** classes\n\n' +
          'You\'re good! 🎉';
      } else {
        var must = AttendIQ.schedule.getMustAttend(queriedSubject.id, threshold);
        return '🔴 **No, don\'t skip ' + queriedSubject.name + '!**\n\n' +
          'Current: **' + pct.toFixed(1) + '%** (below ' + threshold + '%)\n' +
          'After skipping 1 more: **' + projected.toFixed(1) + '%** 📉\n' +
          'You need to attend **' + must + ' more classes** to recover.\n\n' +
          '⚠️ Skipping will make it worse!';
      }
    }

    // "How many [subject] can I skip?"
    if (msg.match(/how\s+many.*(?:skip|bunk|miss|leave)/) && queriedSubject) {
      var cs = AttendIQ.schedule.getCanSkip(queriedSubject.id, threshold);
      var p = AttendIQ.schedule.getAttendancePercentage(queriedSubject.id);
      return '🏖️ **' + queriedSubject.name + ' Skip Allowance**\n\n' +
        'Current: **' + p.toFixed(1) + '%**\n' +
        'You can safely skip: **' + cs + '** more classes\n' +
        (cs > 0 ? '✅ You have room to breathe!' : '🔴 Cannot skip any — attend all classes!');
    }

    // Subject-specific attendance query
    if (queriedSubject && msg.match(/attendance|percentage|%|status|how.*doing/)) {
      var sp = AttendIQ.schedule.getAttendancePercentage(queriedSubject.id);
      var sa = AttendIQ.schedule.getAttendedClasses(queriedSubject.id);
      var sh = AttendIQ.schedule.getTotalHeldClasses(queriedSubject.id);
      var scs = AttendIQ.schedule.getCanSkip(queriedSubject.id, threshold);
      var smu = AttendIQ.schedule.getMustAttend(queriedSubject.id, threshold);
      var badge = sp >= threshold + 5 ? '🟢 Safe' : (sp >= threshold ? '🟡 Warning' : '🔴 Danger');
      return '📊 **' + queriedSubject.name + ' (' + queriedSubject.code + ')**\n\n' +
        'Attendance: **' + sp.toFixed(1) + '%** ' + badge + '\n' +
        'Classes: **' + sa + '/' + sh + '** attended\n' +
        (scs > 0 ? 'Can skip: **' + scs + '** more' : 'Must attend: **' + smu + '** more to reach ' + threshold + '%') + '\n';
    }

    // ---- General queries ----

    // All attendance
    if (msg.match(/attendance|percentage|%|status|overall|all\s+subjects/)) {
      var lines = subjects.map(function(sub) {
        var pct = AttendIQ.schedule.getAttendancePercentage(sub.id);
        var emoji = pct >= threshold + 5 ? '🟢' : (pct >= threshold ? '🟡' : '🔴');
        var skip = AttendIQ.schedule.getCanSkip(sub.id, threshold);
        var must = AttendIQ.schedule.getMustAttend(sub.id, threshold);
        var extra = skip > 0 ? ' (skip ' + skip + ')' : ' (attend ' + must + ')';
        return emoji + ' **' + sub.name + '**: ' + pct.toFixed(1) + '%' + extra;
      });
      var overall = AttendIQ.schedule.getOverallPercentage();
      return '📊 **Attendance Summary** (threshold: ' + threshold + '%)\n\n' +
        '**Overall: ' + overall.toFixed(1) + '%**\n\n' + lines.join('\n');
    }

    // Skip / bunk (general)
    if (msg.match(/skip|bunk|miss|can\s+i\s+leave/)) {
      var skipLines = subjects.map(function(sub) {
        var canSkip = AttendIQ.schedule.getCanSkip(sub.id, threshold);
        return canSkip > 0 ?
          '✅ **' + sub.name + '**: Can skip **' + canSkip + '** more' :
          '🔴 **' + sub.name + '**: Cannot skip any!';
      });
      return '🏖️ **Safe Skips Available**\n\n' + skipLines.join('\n') +
        '\n\n💡 Ask "Can I skip [subject name]?" for detailed analysis.';
    }

    // Recovery / must attend
    if (msg.match(/recover|must attend|need|improve|below|catch|how\s+to\s+reach/)) {
      var recoverLines = subjects.map(function(sub) {
        var pct = AttendIQ.schedule.getAttendancePercentage(sub.id);
        var must = AttendIQ.schedule.getMustAttend(sub.id, threshold);
        if (pct < threshold) {
          return '🔴 **' + sub.name + '** (' + pct.toFixed(1) + '%): Attend **' + must + '** more consecutive classes';
        }
        return '🟢 **' + sub.name + '**: Already above ' + threshold + '% ✓';
      });
      return '📈 **Recovery Plan** (target: ' + threshold + '%)\n\n' + recoverLines.join('\n');
    }

    // Risk / danger
    if (msg.match(/risk|danger|safe|warning|which.*worst|critical/)) {
      var sorted = subjects.map(function(sub) {
        return { name: sub.name, pct: AttendIQ.schedule.getAttendancePercentage(sub.id) };
      }).sort(function(a,b) { return a.pct - b.pct; });

      var riskLines = sorted.map(function(s) {
        var badge = s.pct >= threshold + 5 ? '🟢 Safe' : (s.pct >= threshold ? '🟡 Warning' : '🔴 DANGER');
        return badge + ' — **' + s.name + '**: ' + s.pct.toFixed(1) + '%';
      });
      return '⚡ **Risk Assessment** (worst first)\n\n' + riskLines.join('\n');
    }

    // Today / schedule
    if (msg.match(/today|schedule|class.*today|what.*today/)) {
      var classes = AttendIQ.schedule.getClassesForDate(today);
      var holiday = AttendIQ.schedule.isHoliday(today);
      if (holiday) return '🏖️ Today is **' + holiday.name + '**! No classes. Enjoy! 🎉';
      if (classes.length === 0) return '📅 No classes scheduled today! 🎉';
      var classLines = classes.map(function(c) {
        var st = c.status === 'present' ? '✅' : (c.status === 'absent' ? '❌' : (c.status === 'cancelled' ? '🚫' : '⬜'));
        return st + ' **' + c.subjectName + '** at ' + AttendIQ.dashboard.formatSlot(c.slot);
      });
      return '📅 **Today\'s Schedule** (' + AttendIQ.utils.dayName(today) + ')\n\n' + classLines.join('\n');
    }

    // Tomorrow
    if (msg.match(/tomorrow|kal|tmrw/)) {
      var tmrw = new Date(); tmrw.setDate(tmrw.getDate() + 1);
      var tmrwStr = fmt(tmrw);
      var classes = AttendIQ.schedule.getClassesForDate(tmrwStr);
      var holiday = AttendIQ.schedule.isHoliday(tmrwStr);
      if (holiday) return '🏖️ Tomorrow is **' + holiday.name + '**! No classes.';
      if (classes.length === 0) return '📅 No classes tomorrow!';
      var classLines = classes.map(function(c) {
        return '📚 **' + c.subjectName + '** at ' + AttendIQ.dashboard.formatSlot(c.slot);
      });
      return '📅 **Tomorrow\'s Schedule** (' + AttendIQ.utils.dayName(tmrwStr) + ')\n\n' + classLines.join('\n');
    }

    // Assignments
    if (msg.match(/assignment|homework|due|task|submit|deadline/)) {
      var assignments = AttendIQ.data.getAssignments().filter(function(a) { return a.status !== 'completed'; });
      if (assignments.length === 0) return '📝 No pending assignments! All caught up 🎉';
      var aLines = assignments.sort(function(a,b) { return a.dueDate.localeCompare(b.dueDate); }).map(function(a) {
        var sub = AttendIQ.utils.getSubjectById(a.subjectId);
        var due = AttendIQ.utils.relativeDatetime(a.dueDate, a.dueTime);
        var overdue = new Date(a.dueDate + 'T' + (a.dueTime||'23:59')) < new Date();
        return (overdue ? '🔴' : '📌') + ' **' + a.title + '** (' + (sub ? sub.name : 'General') + ') — ' + due;
      });
      return '📝 **Pending Assignments**\n\n' + aLines.join('\n');
    }

    // Plan holidays / break
    if (msg.match(/plan|holiday|break|vacation|leave.*days|days.*off|week.*off/)) {
      var numMatch = msg.match(/(\d+)\s*(?:days?|classes?)/);
      var num = numMatch ? parseInt(numMatch[1]) : 3;
      var planLines = subjects.map(function(sub) {
        var proj = AttendIQ.schedule.getProjectedPercentage(sub.id, num);
        var safe = proj >= threshold;
        return (safe ? '✅' : '🔴') + ' **' + sub.name + '**: ' + proj.toFixed(1) + '% after skipping ' + num;
      });
      return '🏖️ **Holiday Impact** — Skipping ' + num + ' classes each\n\n' +
        planLines.join('\n') + '\n\n💡 Adjust number: "plan 5 days off"';
    }

    // Hello / hi
    if (msg.match(/^(hi|hello|hey|sup|yo)\b/)) {
      var overall = AttendIQ.schedule.getOverallPercentage();
      return '👋 Hey! Your overall attendance is **' + overall.toFixed(1) + '%**\n\n' +
        'Ask me anything:\n• "Can I skip Physics?"\n• "What\'s my attendance?"\n• "Plan 3 days off"\n• "Tomorrow\'s schedule"';
    }

    // Help
    if (msg.match(/help|what can|commands|features|how.*use/)) {
      return '🤖 **AttendIQ Assistant — Commands**\n\n' +
        '📊 "What\'s my attendance?"\n' +
        '🏖️ "Can I skip Physics?"\n' +
        '🏖️ "How many Math can I skip?"\n' +
        '📈 "How to recover?"\n' +
        '⚡ "Which subjects are at risk?"\n' +
        '📅 "Today\'s schedule" / "Tomorrow"\n' +
        '📝 "What assignments are due?"\n' +
        '🏖️ "Plan 5 days off"\n\n' +
        '**Paste notices:**\n' +
        'Use the ⚡ bar at the top to paste WhatsApp messages.\n' +
        'Use 📸 to upload notice photos (via Google Lens text).\n\n' +
        '💡 **Gemini App method:** Tap "📋 Copy Prompt" below, paste it in the Gemini app with your notice, then paste Gemini\'s JSON response back here!';
    }

    // If asking about a subject but no specific query
    if (queriedSubject) {
      var qp = AttendIQ.schedule.getAttendancePercentage(queriedSubject.id);
      var qa = AttendIQ.schedule.getAttendedClasses(queriedSubject.id);
      var qh = AttendIQ.schedule.getTotalHeldClasses(queriedSubject.id);
      var qcs = AttendIQ.schedule.getCanSkip(queriedSubject.id, threshold);
      var qmu = AttendIQ.schedule.getMustAttend(queriedSubject.id, threshold);
      return '📊 **' + queriedSubject.name + '**\n\n' +
        'Attendance: **' + qp.toFixed(1) + '%** (' + qa + '/' + qh + ')\n' +
        (qcs > 0 ? '✅ Can skip **' + qcs + '** more' : '🔴 Must attend **' + qmu + '** more');
    }

    // Default
    return '🤖 I can help with your attendance! Try:\n\n' +
      '• "What\'s my attendance?"\n' +
      '• "Can I skip [subject]?"\n' +
      '• "Plan 3 days off"\n' +
      '• "Tomorrow\'s schedule"\n' +
      '• "Assignments"\n' +
      '• "Help" for all commands\n\n' +
      '💡 For notice analysis, paste the text in the ⚡ bar at the top!';
  }

  /* ============================================================
     NOTICE ANALYZER
     ============================================================ */
  async function analyzeNotice(input) {
    // input: { type: 'text'|'image', content: string|base64, mimeType? }
    var apiKey = getApiKey();

    // For text: try smart parser first
    if (input.type === 'text') {
      // First check if it's structured JSON from Gemini app
      var structured = parseStructuredInput(input.content);
      if (structured) return structured;

      // Try smart parser
      var smartResult = smartParse(input.content);
      if (smartResult.actions.length > 0) return smartResult;

      // If smart parser found nothing and we have API key, try AI
      if (apiKey) {
        try {
          var prompt = buildAnalyzePrompt(input.content);
          var result = await callGemini(prompt);
          if (result) {
            result = result.replace(/```json\s*/g, '').replace(/```\s*/g, '').trim();
            return JSON.parse(result);
          }
        } catch(e) {
          console.log('API failed, using smart parse result');
        }
      }

      return smartResult; // Return smart parse even if empty
    }

    // For images: need API
    if (input.type === 'image') {
      if (apiKey) {
        try {
          var prompt = buildAnalyzePrompt('Analyze this notice image');
          var result = await callGemini(prompt, input.content, input.mimeType);
          if (result) {
            result = result.replace(/```json\s*/g, '').replace(/```\s*/g, '').trim();
            return JSON.parse(result);
          }
        } catch(e) {
          AttendIQ.utils.showToast('API failed: ' + e.message + '. Use Google Lens to extract text first!', 'warning');
          return { summary: 'Could not analyze image', actions: [] };
        }
      } else {
        AttendIQ.utils.showToast('For image analysis, use Google Lens to copy text first, then paste it here!', 'info');
        return { summary: 'Use Google Lens to extract text from the image, then paste it', actions: [] };
      }
    }

    return { summary: 'No actions detected', actions: [] };
  }

  function buildAnalyzePrompt(text) {
    var subjects = AttendIQ.data.getSubjects();
    var subjectNames = subjects.map(function(s) { return s.name + ' (' + s.code + ')'; }).join(', ');
    var today = AttendIQ.utils.formatDate(new Date());

    return 'Analyze this college notice and extract actionable information.\n' +
      'Today: ' + today + '. Subjects: ' + subjectNames + '\n' +
      'Return ONLY valid JSON (no markdown fences):\n' +
      '{"summary":"one line","actions":[{"type":"holiday|cancellation|reschedule|extra_class|assignment","subject":"name or null","date":"YYYY-MM-DD","endDate":"YYYY-MM-DD or null","time":"HH:MM or null","title":"short desc"}]}\n\n' +
      'Notice:\n' + text;
  }

  /* ============================================================
     NOTICE PREVIEW & APPLY
     ============================================================ */
  function showNoticePreview(parsed) {
    if (!parsed || !parsed.actions || parsed.actions.length === 0) {
      AttendIQ.utils.showToast('No actionable items found. Try rephrasing or use the Gemini App method.', 'info');
      return;
    }

    document.getElementById('notice-summary').textContent = parsed.summary || 'Notice analyzed';

    var typeIcons = {
      holiday: '🏖️', cancellation: '🚫', reschedule: '🔄',
      extra_class: '➕', assignment: '📝', exam: '📋', other: 'ℹ️'
    };

    var listEl = document.getElementById('notice-actions-list');
    listEl.innerHTML = parsed.actions.map(function(action, idx) {
      var icon = typeIcons[action.type] || 'ℹ️';
      var dateStr = action.date || '';
      if (action.endDate && action.endDate !== action.date) dateStr += ' → ' + action.endDate;
      if (action.time) dateStr += ' at ' + action.time;

      return '<div class="notice-action-item">' +
        '<input type="checkbox" class="notice-action-check" data-idx="' + idx + '" checked />' +
        '<span class="notice-action-icon">' + icon + '</span>' +
        '<div class="notice-action-info">' +
          '<div class="notice-action-type">' + action.type.replace(/_/g, ' ') + '</div>' +
          '<div class="notice-action-desc">' + (action.title || action.details || '') + '</div>' +
          '<div class="notice-action-date">' + (action.subject ? action.subject + ' · ' : '') + dateStr + '</div>' +
        '</div>' +
      '</div>';
    }).join('');

    window._noticeActions = parsed.actions;
    AttendIQ.utils.showModal('modal-notice-preview');
  }

  function applyNoticeActions() {
    var actions = window._noticeActions || [];
    var checkboxes = document.querySelectorAll('.notice-action-check');
    var applied = 0;

    checkboxes.forEach(function(cb) {
      if (!cb.checked) return;
      var idx = parseInt(cb.dataset.idx);
      var action = actions[idx];
      if (!action) return;

      var subjectId = action.subjectId || (action.subject ? (matchSubject(action.subject) || {}).id : null) || null;

      switch(action.type) {
        case 'holiday':
          AttendIQ.data.addHoliday(action.title || 'Holiday', action.date, action.endDate || action.date, 'planned');
          applied++;
          break;
        case 'cancellation':
          if (subjectId) { AttendIQ.data.addOverride(action.date, subjectId, 'cancelled'); applied++; }
          else { AttendIQ.utils.showToast('Could not match subject for cancellation', 'warning'); }
          break;
        case 'reschedule':
          if (subjectId) {
            AttendIQ.data.addOverride(action.date, subjectId, 'cancelled');
            if (action.endDate || action.time) {
              AttendIQ.data.addOverride(action.endDate || action.date, subjectId, 'extra', action.time);
            }
            applied++;
          }
          break;
        case 'extra_class':
          if (subjectId) { AttendIQ.data.addOverride(action.date, subjectId, 'extra', action.time); applied++; }
          break;
        case 'assignment':
          if (AttendIQ.assignments) {
            AttendIQ.assignments.add({
              subjectId: subjectId || '',
              title: action.title || 'Assignment',
              dueDate: action.date,
              dueTime: action.time || '23:59',
              priority: action.priority || 'medium',
              description: action.details || ''
            });
            applied++;
          }
          break;
      }
    });

    AttendIQ.data.addNotice({
      source: 'notice', summary: actions.length + ' detected, ' + applied + ' applied', actionsApplied: applied
    });

    AttendIQ.utils.hideModal();
    AttendIQ.utils.showToast(applied + ' action' + (applied !== 1 ? 's' : '') + ' applied ✅', 'success');
    AttendIQ.router.navigate(AttendIQ.router.getCurrent());
  }

  /* ============================================================
     QUICK SHARE / MESSAGE PARSER
     ============================================================ */
  async function parseQuickMessage(text) {
    if (!text || !text.trim()) return;
    text = text.trim();

    // Check for structured JSON first (from Gemini app)
    var structured = parseStructuredInput(text);
    if (structured && structured.actions && structured.actions.length > 0) {
      showNoticePreview(structured);
      return;
    }

    // Smart parse (no API needed)
    var result = smartParse(text);
    if (result.actions.length > 0) {
      showNoticePreview(result);
      return;
    }

    // If smart parse failed, try API
    var apiKey = getApiKey();
    if (apiKey) {
      AttendIQ.utils.showToast('Smart parser didn\'t find actions, trying AI…', 'info');
      var aiResult = await analyzeNotice({ type: 'text', content: text });
      if (aiResult && aiResult.actions && aiResult.actions.length > 0) {
        showNoticePreview(aiResult);
        return;
      }
    }

    AttendIQ.utils.showToast('Could not detect actions. Try phrasing like: "Math class cancelled tomorrow"', 'info');
  }

  /* ============================================================
     CHAT SYSTEM
     ============================================================ */
  async function sendMessage(text, imageFile) {
    if (isProcessing) return;
    if (!text && !imageFile) return;
    isProcessing = true;
    updateStatus('Thinking…');

    if (text) addMessage(text, 'user');

    var imageBase64 = null, mimeType = null;
    if (imageFile) {
      addMessage('📎 Sent: ' + imageFile.name, 'user');
      try {
        var fileData = await readFileAsBase64(imageFile);
        imageBase64 = fileData.base64;
        mimeType = fileData.mimeType;
      } catch(e) {
        addMessage('❌ Failed to read file.', 'ai');
        isProcessing = false; updateStatus('Ready'); return;
      }
    }

    showTyping();

    try {
      // Check for structured JSON paste in chat
      if (text) {
        var structured = parseStructuredInput(text);
        if (structured && structured.actions && structured.actions.length > 0) {
          hideTyping();
          addMessage('📋 I detected structured data! Showing preview…', 'ai');
          showNoticePreview(structured);
          isProcessing = false; updateStatus('Ready'); return;
        }
      }

      var response;
      var apiKey = getApiKey();

      if (apiKey && !imageFile) {
        // Try fallback first for common queries (saves API calls)
        var fallbackResponse = tryFallbackFirst(text);
        if (fallbackResponse) {
          response = fallbackResponse;
        } else {
          // Use API for complex queries
          var context = buildContextPrompt();
          response = await callGemini(context + '\n\nUser: ' + (text || 'Analyze the attached image.'), imageBase64, mimeType);
        }
      } else if (apiKey && imageFile) {
        var context = buildContextPrompt();
        response = await callGemini(context + '\n\nUser: Analyze this image/notice.', imageBase64, mimeType);
      } else {
        response = fallbackChat(text || 'help');
      }

      hideTyping();
      addMessage(response || 'I couldn\'t process that. Try asking differently!', 'ai');
    } catch(err) {
      hideTyping();
      if (err.message.includes('quota')) {
        addMessage('⚠️ API quota exceeded. Using built-in engine instead!\n\n' + fallbackChat(text || 'help'), 'ai');
      } else {
        addMessage('❌ Error: ' + err.message, 'ai');
      }
    }

    isProcessing = false;
    updateStatus('Ready to help');
  }

  // Try to answer common queries without API (saves quota)
  function tryFallbackFirst(text) {
    var msg = text.toLowerCase();
    var commonPatterns = /attendance|percentage|skip|bunk|miss|today|schedule|tomorrow|risk|danger|safe|assignment|homework|help|hi\b|hello|recover|must attend|plan.*off|how many/;
    if (commonPatterns.test(msg)) {
      return fallbackChat(text);
    }
    return null; // Let API handle it
  }

  function buildContextPrompt() {
    var profile = AttendIQ.data.getProfile();
    var subjects = AttendIQ.data.getSubjects();
    var threshold = profile.threshold || 75;
    var today = AttendIQ.utils.formatDate(new Date());

    var subInfo = subjects.map(function(sub) {
      var pct = AttendIQ.schedule.getAttendancePercentage(sub.id);
      var a = AttendIQ.schedule.getAttendedClasses(sub.id);
      var h = AttendIQ.schedule.getTotalHeldClasses(sub.id);
      var cs = AttendIQ.schedule.getCanSkip(sub.id, threshold);
      return sub.name + ': ' + pct.toFixed(1) + '% (' + a + '/' + h + '), skip:' + cs;
    }).join('; ');

    return 'You are AttendIQ AI. Student: ' + (profile.name || '?') + ', ' + (profile.college || '?') +
      '. Threshold: ' + threshold + '%. Today: ' + today +
      '. Subjects: ' + subInfo +
      '. Be concise, use emojis, always show numbers when asked about attendance.';
  }

  /* ============================================================
     CHAT UI HELPERS
     ============================================================ */
  function addMessage(text, sender) {
    var container = document.getElementById('chat-messages');
    if (!container) return;
    var time = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    var msgDiv = document.createElement('div');
    msgDiv.className = 'chat-msg ' + sender;

    var formatted = text;
    if (sender === 'ai') {
      formatted = formatted.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>');
    }

    var bubbleContent = sender === 'user' ? escHtml(text) : formatted;

    // Add copy-prompt button for AI messages that mention Gemini App method
    var extra = '';
    if (sender === 'ai' && text.includes('Copy Prompt')) {
      extra = '<button class="asgn-action-btn copy-gemini-prompt" style="margin-top:8px">📋 Copy Prompt for Gemini App</button>';
    }

    msgDiv.innerHTML = '<div class="chat-bubble">' + bubbleContent + extra + '</div>' +
      '<div class="chat-time">' + time + '</div>';

    container.appendChild(msgDiv);
    container.scrollTop = container.scrollHeight;

    // Copy prompt button handler
    var copyBtn = msgDiv.querySelector('.copy-gemini-prompt');
    if (copyBtn) {
      copyBtn.addEventListener('click', function() {
        var prompt = getGeminiPrompt();
        navigator.clipboard.writeText(prompt).then(function() {
          AttendIQ.utils.showToast('Prompt copied! Paste it in Gemini app with your notice.', 'success');
        });
      });
    }

    chatHistory.push({ text: text, sender: sender });
  }

  function showTyping() {
    var container = document.getElementById('chat-messages');
    if (!container) return;
    var div = document.createElement('div');
    div.className = 'chat-msg ai'; div.id = 'typing-indicator';
    div.innerHTML = '<div class="chat-bubble typing-indicator"><span class="typing-dot"></span><span class="typing-dot"></span><span class="typing-dot"></span></div>';
    container.appendChild(div);
    container.scrollTop = container.scrollHeight;
  }

  function hideTyping() { var el = document.getElementById('typing-indicator'); if (el) el.remove(); }

  function updateStatus(text) { var el = document.getElementById('chat-status'); if (el) el.textContent = text; }

  function escHtml(str) { var d = document.createElement('div'); d.textContent = str||''; return d.innerHTML; }

  function readFileAsBase64(file) {
    return new Promise(function(resolve, reject) {
      var reader = new FileReader();
      reader.onload = function() { resolve({ base64: reader.result.split(',')[1], mimeType: file.type }); };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function fmt(d) { return AttendIQ.utils.formatDate(d); }

  /* ============================================================
     INIT
     ============================================================ */
  function init() {
    var toggleBtn = document.getElementById('chat-toggle');
    var panel = document.getElementById('chat-panel');
    var backdrop = document.getElementById('chat-backdrop');
    var closeBtn = document.getElementById('chat-close-btn');

    function openChat() {
      panel.classList.add('open'); backdrop.classList.remove('hidden'); isOpen = true;
      if (chatHistory.length === 0) {
        addMessage('Hi! 👋 I\'m your AttendIQ assistant.\n\n' +
          '**Ask me:**\n• "Can I skip Physics?"\n• "What\'s my attendance?"\n• "Plan 3 days off"\n\n' +
          '**Paste notices:**\nPaste WhatsApp messages or Google Lens text in the ⚡ bar or here!\n\n' +
          '**Gemini App method:**\nType "help" to learn how to use the Gemini app for notice analysis — no API key needed!', 'ai');
      }
      document.getElementById('chat-input').focus();
    }

    function closeChat() { panel.classList.remove('open'); backdrop.classList.add('hidden'); isOpen = false; }

    if (toggleBtn) toggleBtn.addEventListener('click', function() { isOpen ? closeChat() : openChat(); });
    if (closeBtn) closeBtn.addEventListener('click', closeChat);
    if (backdrop) backdrop.addEventListener('click', closeChat);

    // Send
    var sendBtn = document.getElementById('chat-send-btn');
    var chatInput = document.getElementById('chat-input');
    if (sendBtn) sendBtn.addEventListener('click', function() {
      var t = chatInput.value.trim(); if (t) { chatInput.value = ''; sendMessage(t); }
    });
    if (chatInput) chatInput.addEventListener('keydown', function(e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); var t = chatInput.value.trim(); if (t) { chatInput.value = ''; sendMessage(t); } }
    });

    // Attach image
    var attachBtn = document.getElementById('chat-attach-btn');
    var imageInput = document.getElementById('chat-image-input');
    if (attachBtn) attachBtn.addEventListener('click', function() { imageInput.click(); });
    if (imageInput) imageInput.addEventListener('change', function() {
      if (imageInput.files[0]) { sendMessage('', imageInput.files[0]); imageInput.value = ''; }
    });

    // Quick share bar
    var quickInput = document.getElementById('quick-share-input');
    var quickBtn = document.getElementById('quick-share-btn');
    if (quickBtn) quickBtn.addEventListener('click', function() {
      var t = quickInput.value.trim(); if (t) { quickInput.value = ''; parseQuickMessage(t); }
    });
    if (quickInput) quickInput.addEventListener('keydown', function(e) {
      if (e.key === 'Enter') { e.preventDefault(); var t = quickInput.value.trim(); if (t) { quickInput.value = ''; parseQuickMessage(t); } }
    });

    // Notice upload
    var noticeBtn = document.getElementById('notice-upload-btn');
    if (noticeBtn) noticeBtn.addEventListener('click', function() {
      document.getElementById('notice-preview-area').classList.add('hidden');
      document.getElementById('notice-text-input').value = '';
      window._noticeFile = null;
      AttendIQ.utils.showModal('modal-notice-upload');
    });

    var dropZone = document.getElementById('notice-drop-zone');
    var fileInput = document.getElementById('notice-file-input');
    if (dropZone) {
      dropZone.addEventListener('click', function() { fileInput.click(); });
      dropZone.addEventListener('dragover', function(e) { e.preventDefault(); dropZone.classList.add('drag-over'); });
      dropZone.addEventListener('dragleave', function() { dropZone.classList.remove('drag-over'); });
      dropZone.addEventListener('drop', function(e) {
        e.preventDefault(); dropZone.classList.remove('drag-over');
        if (e.dataTransfer.files[0]) handleNoticeFile(e.dataTransfer.files[0]);
      });
    }
    if (fileInput) fileInput.addEventListener('change', function() {
      if (fileInput.files[0]) handleNoticeFile(fileInput.files[0]);
    });

    // Paste handler
    document.addEventListener('paste', function(e) {
      var modal = document.getElementById('modal-notice-upload');
      if (modal && !modal.classList.contains('hidden')) {
        var items = e.clipboardData.items;
        for (var i = 0; i < items.length; i++) {
          if (items[i].type.indexOf('image') !== -1) { handleNoticeFile(items[i].getAsFile()); break; }
        }
      }
    });

    // Analyze button
    var analyzeBtn = document.getElementById('notice-analyze-btn');
    if (analyzeBtn) analyzeBtn.addEventListener('click', async function() {
      var textInput = document.getElementById('notice-text-input').value.trim();
      analyzeBtn.innerHTML = '<span class="loading-spinner"></span> Analyzing…';
      analyzeBtn.disabled = true;
      try {
        if (window._noticeFile) {
          var base64Data = await readFileAsBase64(window._noticeFile);
          var result = await analyzeNotice({ type: 'image', content: base64Data.base64, mimeType: base64Data.mimeType });
          if (result) showNoticePreview(result);
        } else if (textInput) {
          await parseQuickMessage(textInput);
        } else {
          AttendIQ.utils.showToast('Upload an image or paste text first', 'warning');
        }
      } catch(e) {
        AttendIQ.utils.showToast('Analysis failed: ' + e.message, 'error');
      }
      analyzeBtn.innerHTML = '<i class="fas fa-magic"></i> Analyze';
      analyzeBtn.disabled = false;
    });

    // Apply notice actions
    var applyBtn = document.getElementById('notice-apply-btn');
    if (applyBtn) applyBtn.addEventListener('click', applyNoticeActions);
  }

  function handleNoticeFile(file) {
    window._noticeFile = file;
    if (file.type.startsWith('image/')) {
      var reader = new FileReader();
      reader.onload = function() {
        document.getElementById('notice-preview-img').src = reader.result;
        document.getElementById('notice-preview-area').classList.remove('hidden');
      };
      reader.readAsDataURL(file);
    }
    AttendIQ.utils.showToast('File loaded: ' + file.name, 'info');
  }

  return {
    init: init, sendMessage: sendMessage, parseQuickMessage: parseQuickMessage,
    analyzeNotice: analyzeNotice, fallbackChat: fallbackChat,
    smartParse: smartParse, getGeminiPrompt: getGeminiPrompt
  };
}());

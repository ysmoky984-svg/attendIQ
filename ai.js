/* ============================================================
   ai.js — AttendIQ AI Assistant
   Gemini API chat, notice analyzer, message parser, fallback engine
   ============================================================ */

var AttendIQ = window.AttendIQ || {};

AttendIQ.ai = (function() {
  var chatHistory = [];
  var isOpen = false;
  var isProcessing = false;

  /* ==== GEMINI API ==== */
  var API_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent';

  function getApiKey() {
    return AttendIQ.data.getGeminiKey();
  }

  async function callGemini(prompt, imageBase64, mimeType) {
    var apiKey = getApiKey();
    if (!apiKey) return null;

    var parts = [];
    parts.push({ text: prompt });

    if (imageBase64) {
      parts.push({
        inline_data: {
          mime_type: mimeType || 'image/jpeg',
          data: imageBase64
        }
      });
    }

    try {
      var resp = await fetch(API_URL + '?key=' + apiKey, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: parts }],
          generationConfig: { temperature: 0.7, maxOutputTokens: 2048 }
        })
      });

      if (!resp.ok) {
        var errData = await resp.json().catch(function() { return {}; });
        throw new Error(errData.error ? errData.error.message : 'API error ' + resp.status);
      }

      var data = await resp.json();
      if (data.candidates && data.candidates[0] && data.candidates[0].content) {
        return data.candidates[0].content.parts[0].text;
      }
      return 'No response from AI.';
    } catch(err) {
      console.error('Gemini API error:', err);
      throw err;
    }
  }

  /* ==== CONTEXT BUILDER ==== */
  function buildContextPrompt() {
    var profile = AttendIQ.data.getProfile();
    var subjects = AttendIQ.data.getSubjects();
    var holidays = AttendIQ.data.getHolidays();
    var threshold = profile.threshold || 75;
    var today = AttendIQ.utils.formatDate(new Date());

    var subjectInfo = subjects.map(function(sub) {
      var pct = AttendIQ.schedule.getAttendancePercentage(sub.id);
      var attended = AttendIQ.schedule.getAttendedClasses(sub.id);
      var held = AttendIQ.schedule.getTotalHeldClasses(sub.id);
      var canSkip = AttendIQ.schedule.getCanSkip(sub.id, threshold);
      var mustAttend = AttendIQ.schedule.getMustAttend(sub.id, threshold);
      return '- ' + sub.name + ' (' + sub.code + '): ' + pct.toFixed(1) + '% (' + attended + '/' + held + ' classes), ' +
        (canSkip > 0 ? 'can skip ' + canSkip + ' more' : 'must attend ' + mustAttend + ' to reach ' + threshold + '%');
    }).join('\n');

    var todayClasses = AttendIQ.schedule.getClassesForDate(today);
    var todayInfo = todayClasses.length > 0 ?
      todayClasses.map(function(c) { return c.subjectName + ' at ' + c.slot + ' (' + c.status + ')'; }).join(', ') :
      'No classes today';

    var upcomingHolidays = holidays.filter(function(h) { return h.startDate >= today; })
      .map(function(h) { return h.name + ' (' + h.startDate + (h.startDate !== h.endDate ? ' to ' + h.endDate : '') + ')'; })
      .join(', ') || 'None';

    var assignments = AttendIQ.data.getAssignments();
    var pendingAssignments = assignments.filter(function(a) { return a.status !== 'completed'; })
      .map(function(a) {
        var sub = AttendIQ.utils.getSubjectById(a.subjectId);
        return a.title + (sub ? ' (' + sub.name + ')' : '') + ' due ' + a.dueDate;
      }).join(', ') || 'None';

    return 'You are AttendIQ, an AI assistant for a student\'s personal attendance tracker app.\n\n' +
      'STUDENT INFO:\n' +
      '- Name: ' + (profile.name || 'Student') + '\n' +
      '- College: ' + (profile.college || 'N/A') + '\n' +
      '- Semester: ' + (profile.semester || 'N/A') + '\n' +
      '- Semester: ' + (profile.semesterStart || '?') + ' to ' + (profile.semesterEnd || '?') + '\n' +
      '- Attendance Threshold: ' + threshold + '%\n' +
      '- Today: ' + today + ' (' + AttendIQ.utils.dayName(today) + ')\n\n' +
      'SUBJECTS & ATTENDANCE:\n' + subjectInfo + '\n\n' +
      'TODAY\'S CLASSES: ' + todayInfo + '\n\n' +
      'UPCOMING HOLIDAYS: ' + upcomingHolidays + '\n\n' +
      'PENDING ASSIGNMENTS: ' + pendingAssignments + '\n\n' +
      'FORMULAS:\n' +
      '- Attendance % = (attended / total held) × 100\n' +
      '- Classes held excludes holidays and cancelled classes\n' +
      '- canSkip = floor((attended - threshold×totalHeld) / threshold)\n' +
      '- mustAttend = ceil((threshold×totalHeld - attended) / (1 - threshold))\n\n' +
      'RULES:\n' +
      '- Respond helpfully and concisely. Use emojis.\n' +
      '- When asked about skipping, always calculate the exact impact with numbers.\n' +
      '- If attendance is at risk, warn the student clearly.\n' +
      '- Be friendly, like a helpful study buddy.\n' +
      '- Keep responses under 200 words unless the student asks for detail.\n';
  }

  /* ==== FALLBACK RULE ENGINE ==== */
  function fallbackChat(message) {
    var msg = message.toLowerCase().trim();
    var subjects = AttendIQ.data.getSubjects();
    var profile = AttendIQ.data.getProfile();
    var threshold = profile.threshold || 75;
    var today = AttendIQ.utils.formatDate(new Date());

    // Attendance / percentage
    if (msg.match(/attendance|percentage|%|status|overall/)) {
      var lines = subjects.map(function(sub) {
        var pct = AttendIQ.schedule.getAttendancePercentage(sub.id);
        var emoji = pct >= threshold + 5 ? '🟢' : (pct >= threshold ? '🟡' : '🔴');
        return emoji + ' **' + sub.name + '**: ' + pct.toFixed(1) + '%';
      });
      var overall = AttendIQ.schedule.getOverallPercentage();
      return '📊 **Your Attendance Summary**\n\nOverall: **' + overall.toFixed(1) + '%**\n\n' + lines.join('\n');
    }

    // Skip / bunk
    if (msg.match(/skip|bunk|miss|leave|absent/)) {
      var skipLines = subjects.map(function(sub) {
        var canSkip = AttendIQ.schedule.getCanSkip(sub.id, threshold);
        return canSkip > 0 ?
          '✅ **' + sub.name + '**: Can skip ' + canSkip + ' more classes' :
          '⚠️ **' + sub.name + '**: Cannot skip any more!';
      });
      return '🏖️ **Safe Skips Available**\n\n' + skipLines.join('\n');
    }

    // Recover / must attend
    if (msg.match(/recover|must attend|need|improve|below|catch/)) {
      var recoverLines = subjects.map(function(sub) {
        var pct = AttendIQ.schedule.getAttendancePercentage(sub.id);
        var must = AttendIQ.schedule.getMustAttend(sub.id, threshold);
        if (pct < threshold) {
          return '🔴 **' + sub.name + '** (' + pct.toFixed(1) + '%): Must attend **' + must + '** more classes';
        }
        return '🟢 **' + sub.name + '**: Already above ' + threshold + '%';
      });
      return '📈 **Recovery Plan**\n\n' + recoverLines.join('\n');
    }

    // Risk / danger / safe
    if (msg.match(/risk|danger|safe|warning|which.*worst/)) {
      var riskLines = subjects.map(function(sub) {
        var pct = AttendIQ.schedule.getAttendancePercentage(sub.id);
        var badge = pct >= threshold + 5 ? '🟢 Safe' : (pct >= threshold ? '🟡 Warning' : '🔴 DANGER');
        return badge + ' — **' + sub.name + '**: ' + pct.toFixed(1) + '%';
      }).sort();
      return '⚡ **Risk Assessment**\n\n' + riskLines.join('\n');
    }

    // Today / schedule
    if (msg.match(/today|schedule|class.*today|what.*today/)) {
      var classes = AttendIQ.schedule.getClassesForDate(today);
      if (classes.length === 0) return '📅 No classes today! Enjoy your day off 🎉';
      var classLines = classes.map(function(c) {
        var statusEmoji = c.status === 'present' ? '✅' : (c.status === 'absent' ? '❌' : (c.status === 'cancelled' ? '🚫' : '⬜'));
        return statusEmoji + ' **' + c.subjectName + '** at ' + AttendIQ.dashboard.formatSlot(c.slot);
      });
      return '📅 **Today\'s Schedule** (' + AttendIQ.utils.dayName(today) + ')\n\n' + classLines.join('\n');
    }

    // Assignments
    if (msg.match(/assignment|homework|due|task|submit/)) {
      var assignments = AttendIQ.data.getAssignments().filter(function(a) { return a.status !== 'completed'; });
      if (assignments.length === 0) return '📝 No pending assignments! You\'re all caught up 🎉';
      var aLines = assignments.map(function(a) {
        var sub = AttendIQ.utils.getSubjectById(a.subjectId);
        return '📌 **' + a.title + '** (' + (sub ? sub.name : 'General') + ') — due ' + AttendIQ.utils.relativeDate(a.dueDate);
      });
      return '📝 **Pending Assignments**\n\n' + aLines.join('\n');
    }

    // Help
    if (msg.match(/help|what can|commands|features/)) {
      return '👋 **I can help you with:**\n\n' +
        '📊 "What\'s my attendance?" — View all percentages\n' +
        '🏖️ "How many can I skip?" — Safe bunks per subject\n' +
        '📈 "How to recover?" — Classes needed to reach ' + threshold + '%\n' +
        '⚡ "Which subjects are at risk?" — Risk levels\n' +
        '📅 "What\'s today\'s schedule?" — Today\'s classes\n' +
        '📝 "What assignments are due?" — Pending tasks\n\n' +
        '💡 **Tip:** Add your Gemini API key in Settings for AI-powered notice analysis and smarter conversations!';
    }

    // Default
    return '🤖 I understood your message, but I need a Gemini API key for advanced queries.\n\n' +
      'Meanwhile, try asking me about:\n' +
      '• **attendance** / **percentage**\n' +
      '• **skip** / **bunk**\n' +
      '• **risk** / **danger**\n' +
      '• **today\'s schedule**\n' +
      '• **assignments**\n\n' +
      '💡 Go to **Settings → AI Assistant** to add your free Gemini API key!';
  }

  /* ==== NOTICE ANALYZER ==== */
  async function analyzeNotice(input) {
    // input: { type: 'text'|'image'|'file', content: string|base64, mimeType?, fileName? }
    var apiKey = getApiKey();

    if (!apiKey) {
      AttendIQ.utils.showToast('Add your Gemini API key in Settings to analyze notices', 'warning');
      return null;
    }

    var subjects = AttendIQ.data.getSubjects();
    var subjectNames = subjects.map(function(s) { return s.name + ' (' + s.code + ')'; }).join(', ');
    var today = AttendIQ.utils.formatDate(new Date());

    var prompt = 'Analyze this college notice/message and extract ALL actionable information.\n' +
      'Today\'s date is ' + today + '.\n' +
      'Student\'s subjects: ' + subjectNames + '\n\n' +
      'Return ONLY a valid JSON object with this exact structure (no markdown, no code fences):\n' +
      '{\n' +
      '  "summary": "Brief one-line summary of the notice",\n' +
      '  "actions": [\n' +
      '    {\n' +
      '      "type": "holiday" | "cancellation" | "reschedule" | "extra_class" | "assignment" | "exam" | "other",\n' +
      '      "subject": "subject name or null if applies to all",\n' +
      '      "date": "YYYY-MM-DD",\n' +
      '      "endDate": "YYYY-MM-DD or null",\n' +
      '      "time": "HH:MM or null",\n' +
      '      "title": "short description",\n' +
      '      "details": "additional details"\n' +
      '    }\n' +
      '  ]\n' +
      '}\n\n' +
      'If the notice is not related to academics, return: {"summary":"Not academic","actions":[]}\n';

    if (input.type === 'text') {
      prompt += '\nThe notice/message text:\n' + input.content;
    }

    try {
      var imageData = null;
      var mimeType = null;
      if (input.type === 'image') {
        imageData = input.content;
        mimeType = input.mimeType || 'image/jpeg';
      }

      var result = await callGemini(prompt, imageData, mimeType);
      if (!result) throw new Error('Empty response');

      // Clean up response — remove markdown code fences if present
      result = result.replace(/```json\s*/g, '').replace(/```\s*/g, '').trim();

      var parsed = JSON.parse(result);
      return parsed;
    } catch(err) {
      console.error('Notice analysis error:', err);
      AttendIQ.utils.showToast('Failed to analyze notice: ' + err.message, 'error');
      return null;
    }
  }

  function showNoticePreview(parsed) {
    if (!parsed || !parsed.actions || parsed.actions.length === 0) {
      AttendIQ.utils.showToast('No actionable items found in the notice', 'info');
      return;
    }

    document.getElementById('notice-summary').textContent = parsed.summary || 'Notice analyzed';

    var listEl = document.getElementById('notice-actions-list');
    var typeIcons = {
      holiday: '🏖️', cancellation: '🚫', reschedule: '🔄',
      extra_class: '➕', assignment: '📝', exam: '📋', other: 'ℹ️'
    };

    listEl.innerHTML = parsed.actions.map(function(action, idx) {
      var icon = typeIcons[action.type] || 'ℹ️';
      var dateStr = action.date || '';
      if (action.endDate && action.endDate !== action.date) dateStr += ' → ' + action.endDate;
      if (action.time) dateStr += ' at ' + action.time;

      return '<div class="notice-action-item">' +
        '<input type="checkbox" class="notice-action-check" data-idx="' + idx + '" checked />' +
        '<span class="notice-action-icon">' + icon + '</span>' +
        '<div class="notice-action-info">' +
          '<div class="notice-action-type">' + action.type.replace('_', ' ') + '</div>' +
          '<div class="notice-action-desc">' + (action.title || action.details || '') + '</div>' +
          '<div class="notice-action-date">' + (action.subject ? action.subject + ' · ' : '') + dateStr + '</div>' +
        '</div>' +
      '</div>';
    }).join('');

    // Store parsed data for apply button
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

      var subjectId = matchSubject(action.subject);

      switch(action.type) {
        case 'holiday':
          AttendIQ.data.addHoliday(
            action.title || 'Holiday',
            action.date,
            action.endDate || action.date,
            'planned'
          );
          applied++;
          break;

        case 'cancellation':
          if (subjectId) {
            AttendIQ.data.addOverride(action.date, subjectId, 'cancelled');
            applied++;
          }
          break;

        case 'reschedule':
          if (subjectId) {
            // Cancel original
            AttendIQ.data.addOverride(action.date, subjectId, 'cancelled');
            // Add extra class if end date/time given
            if (action.endDate || action.time) {
              AttendIQ.data.addOverride(
                action.endDate || action.date,
                subjectId,
                'extra',
                action.time
              );
            }
            applied++;
          }
          break;

        case 'extra_class':
          if (subjectId) {
            AttendIQ.data.addOverride(action.date, subjectId, 'extra', action.time);
            applied++;
          }
          break;

        case 'assignment':
          if (AttendIQ.assignments) {
            AttendIQ.assignments.add({
              subjectId: subjectId || '',
              title: action.title || 'Assignment',
              dueDate: action.date,
              dueTime: action.time || '23:59',
              priority: 'medium',
              description: action.details || ''
            });
            applied++;
          }
          break;

        default:
          // Store as notice
          break;
      }
    });

    AttendIQ.data.addNotice({
      source: 'notice',
      summary: (window._noticeActions && window._noticeActions.length) + ' actions detected',
      actionsApplied: applied
    });

    AttendIQ.utils.hideModal();
    AttendIQ.utils.showToast(applied + ' action' + (applied !== 1 ? 's' : '') + ' applied ✅', 'success');

    // Refresh current view
    var current = AttendIQ.router.getCurrent();
    AttendIQ.router.navigate(current);
  }

  function matchSubject(nameFromNotice) {
    if (!nameFromNotice) return null;
    var subjects = AttendIQ.data.getSubjects();
    var lower = nameFromNotice.toLowerCase();

    // Exact match
    var match = subjects.find(function(s) {
      return s.name.toLowerCase() === lower || s.code.toLowerCase() === lower;
    });
    if (match) return match.id;

    // Partial match
    match = subjects.find(function(s) {
      return lower.includes(s.name.toLowerCase()) || s.name.toLowerCase().includes(lower) ||
             (s.code && (lower.includes(s.code.toLowerCase()) || s.code.toLowerCase().includes(lower)));
    });
    if (match) return match.id;

    return null;
  }

  /* ==== QUICK SHARE / MESSAGE PARSER ==== */
  async function parseQuickMessage(text) {
    if (!text || !text.trim()) return;
    text = text.trim();

    var apiKey = getApiKey();
    if (apiKey) {
      // Use AI to analyze
      AttendIQ.utils.showToast('Analyzing message with AI…', 'info');
      var result = await analyzeNotice({ type: 'text', content: text });
      if (result) {
        showNoticePreview(result);
      }
    } else {
      // Basic rule-based parsing
      var result = ruleBasedParse(text);
      if (result && result.actions.length > 0) {
        showNoticePreview(result);
      } else {
        AttendIQ.utils.showToast('Could not parse message. Add a Gemini API key for smarter analysis.', 'warning');
      }
    }
  }

  function ruleBasedParse(text) {
    var lower = text.toLowerCase();
    var actions = [];
    var today = AttendIQ.utils.formatDate(new Date());
    var tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    var tomorrowStr = AttendIQ.utils.formatDate(tomorrow);

    // Date detection
    var date = today;
    if (lower.includes('tomorrow')) date = tomorrowStr;
    var dateMatch = text.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-]?(\d{2,4})?/);
    if (dateMatch) {
      var day = dateMatch[1].padStart(2,'0');
      var month = dateMatch[2].padStart(2,'0');
      var year = dateMatch[3] || new Date().getFullYear();
      if (String(year).length === 2) year = '20' + year;
      date = year + '-' + month + '-' + day;
    }

    // Subject detection
    var subjects = AttendIQ.data.getSubjects();
    var detectedSubject = null;
    subjects.forEach(function(s) {
      if (lower.includes(s.name.toLowerCase()) || (s.code && lower.includes(s.code.toLowerCase()))) {
        detectedSubject = s.name;
      }
    });

    // Cancellation
    if (lower.match(/cancel|no class|won't be|not be held|suspended/)) {
      actions.push({
        type: 'cancellation',
        subject: detectedSubject,
        date: date,
        title: (detectedSubject || 'Class') + ' cancelled',
        details: text
      });
    }

    // Holiday
    if (lower.match(/holiday|off day|college closed|institute closed|no college|leave/)) {
      actions.push({
        type: 'holiday',
        subject: null,
        date: date,
        title: 'Holiday',
        details: text
      });
    }

    // Extra class
    if (lower.match(/extra class|additional class|special class|makeup class/)) {
      actions.push({
        type: 'extra_class',
        subject: detectedSubject,
        date: date,
        title: 'Extra ' + (detectedSubject || 'class'),
        details: text
      });
    }

    // Assignment
    if (lower.match(/assignment|submit|submission|homework|report|project due/)) {
      actions.push({
        type: 'assignment',
        subject: detectedSubject,
        date: date,
        title: 'Assignment: ' + (detectedSubject || 'General'),
        details: text
      });
    }

    // Reschedule
    if (lower.match(/reschedule|shifted|moved|postpone|prepone/)) {
      actions.push({
        type: 'reschedule',
        subject: detectedSubject,
        date: date,
        title: (detectedSubject || 'Class') + ' rescheduled',
        details: text
      });
    }

    return {
      summary: actions.length > 0 ? 'Found ' + actions.length + ' item(s) in message' : 'No actionable items found',
      actions: actions
    };
  }

  /* ==== CHAT SYSTEM ==== */
  async function sendMessage(text, imageFile) {
    if (isProcessing) return;
    if (!text && !imageFile) return;

    isProcessing = true;
    updateStatus('Thinking…');

    // Add user message
    if (text) addMessage(text, 'user');

    // Handle image
    var imageBase64 = null;
    var mimeType = null;
    if (imageFile) {
      addMessage('📎 Sent an image: ' + imageFile.name, 'user');
      try {
        var result = await readFileAsBase64(imageFile);
        imageBase64 = result.base64;
        mimeType = result.mimeType;
      } catch(e) {
        addMessage('❌ Failed to read image.', 'ai');
        isProcessing = false;
        updateStatus('Ready');
        return;
      }
    }

    // Show typing
    showTyping();

    try {
      var apiKey = getApiKey();
      var response;

      if (apiKey) {
        // Build prompt with context
        var context = buildContextPrompt();
        var userPrompt = context + '\n\nUser message: ' + (text || 'Please analyze the attached image/notice.');
        response = await callGemini(userPrompt, imageBase64, mimeType);
      } else {
        response = fallbackChat(text || 'analyze image');
      }

      hideTyping();
      addMessage(response || 'Sorry, I couldn\'t generate a response.', 'ai');
    } catch(err) {
      hideTyping();
      addMessage('❌ Error: ' + err.message + '\n\nPlease check your API key in Settings.', 'ai');
    }

    isProcessing = false;
    updateStatus('Ready to help');
  }

  function addMessage(text, sender) {
    var container = document.getElementById('chat-messages');
    if (!container) return;

    var time = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    var msgDiv = document.createElement('div');
    msgDiv.className = 'chat-msg ' + sender;

    // Convert markdown-like formatting for AI messages
    var formatted = text;
    if (sender === 'ai') {
      formatted = formatted
        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
        .replace(/\n/g, '<br>');
    }

    msgDiv.innerHTML = '<div class="chat-bubble">' + (sender === 'user' ? escHtml(text) : formatted) + '</div>' +
      '<div class="chat-time">' + time + '</div>';

    container.appendChild(msgDiv);
    container.scrollTop = container.scrollHeight;

    chatHistory.push({ text: text, sender: sender, time: time });
  }

  function showTyping() {
    var container = document.getElementById('chat-messages');
    if (!container) return;
    var div = document.createElement('div');
    div.className = 'chat-msg ai';
    div.id = 'typing-indicator';
    div.innerHTML = '<div class="chat-bubble typing-indicator">' +
      '<span class="typing-dot"></span><span class="typing-dot"></span><span class="typing-dot"></span>' +
    '</div>';
    container.appendChild(div);
    container.scrollTop = container.scrollHeight;
  }

  function hideTyping() {
    var el = document.getElementById('typing-indicator');
    if (el) el.remove();
  }

  function updateStatus(text) {
    var el = document.getElementById('chat-status');
    if (el) el.textContent = text;
  }

  function escHtml(str) {
    var div = document.createElement('div');
    div.textContent = str || '';
    return div.innerHTML;
  }

  function readFileAsBase64(file) {
    return new Promise(function(resolve, reject) {
      var reader = new FileReader();
      reader.onload = function() {
        var base64 = reader.result.split(',')[1];
        resolve({ base64: base64, mimeType: file.type });
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  /* ==== INIT ==== */
  function init() {
    // Chat toggle
    var toggleBtn = document.getElementById('chat-toggle');
    var panel = document.getElementById('chat-panel');
    var backdrop = document.getElementById('chat-backdrop');
    var closeBtn = document.getElementById('chat-close-btn');

    function openChat() {
      panel.classList.add('open');
      backdrop.classList.remove('hidden');
      isOpen = true;
      if (chatHistory.length === 0) {
        addMessage('Hi! 👋 I\'m your AttendIQ assistant. Ask me anything about your attendance, or share a notice/screenshot for me to analyze! 📸\n\nTry: "What\'s my attendance?" or "Can I skip tomorrow?"', 'ai');
      }
      document.getElementById('chat-input').focus();
    }

    function closeChat() {
      panel.classList.remove('open');
      backdrop.classList.add('hidden');
      isOpen = false;
    }

    if (toggleBtn) toggleBtn.addEventListener('click', function() {
      isOpen ? closeChat() : openChat();
    });
    if (closeBtn) closeBtn.addEventListener('click', closeChat);
    if (backdrop) backdrop.addEventListener('click', closeChat);

    // Send message
    var sendBtn = document.getElementById('chat-send-btn');
    var chatInput = document.getElementById('chat-input');

    if (sendBtn) sendBtn.addEventListener('click', function() {
      var text = chatInput.value.trim();
      if (text) { chatInput.value = ''; sendMessage(text); }
    });
    if (chatInput) chatInput.addEventListener('keydown', function(e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        var text = chatInput.value.trim();
        if (text) { chatInput.value = ''; sendMessage(text); }
      }
    });

    // Attach image in chat
    var attachBtn = document.getElementById('chat-attach-btn');
    var imageInput = document.getElementById('chat-image-input');
    if (attachBtn) attachBtn.addEventListener('click', function() { imageInput.click(); });
    if (imageInput) imageInput.addEventListener('change', function() {
      if (imageInput.files[0]) {
        sendMessage('', imageInput.files[0]);
        imageInput.value = '';
      }
    });

    // Quick share bar
    var quickInput = document.getElementById('quick-share-input');
    var quickBtn = document.getElementById('quick-share-btn');
    if (quickBtn) quickBtn.addEventListener('click', function() {
      var text = quickInput.value.trim();
      if (text) { quickInput.value = ''; parseQuickMessage(text); }
    });
    if (quickInput) quickInput.addEventListener('keydown', function(e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        var text = quickInput.value.trim();
        if (text) { quickInput.value = ''; parseQuickMessage(text); }
      }
    });

    // Notice upload button
    var noticeBtn = document.getElementById('notice-upload-btn');
    if (noticeBtn) noticeBtn.addEventListener('click', function() {
      document.getElementById('notice-preview-area').classList.add('hidden');
      document.getElementById('notice-text-input').value = '';
      AttendIQ.utils.showModal('modal-notice-upload');
    });

    // Notice drop zone
    var dropZone = document.getElementById('notice-drop-zone');
    var fileInput = document.getElementById('notice-file-input');

    if (dropZone) {
      dropZone.addEventListener('click', function() { fileInput.click(); });
      dropZone.addEventListener('dragover', function(e) { e.preventDefault(); dropZone.classList.add('drag-over'); });
      dropZone.addEventListener('dragleave', function() { dropZone.classList.remove('drag-over'); });
      dropZone.addEventListener('drop', function(e) {
        e.preventDefault();
        dropZone.classList.remove('drag-over');
        if (e.dataTransfer.files[0]) handleNoticeFile(e.dataTransfer.files[0]);
      });
    }
    if (fileInput) fileInput.addEventListener('change', function() {
      if (fileInput.files[0]) handleNoticeFile(fileInput.files[0]);
    });

    // Paste handler for notice zone
    document.addEventListener('paste', function(e) {
      var modal = document.getElementById('modal-notice-upload');
      if (modal && !modal.classList.contains('hidden')) {
        var items = e.clipboardData.items;
        for (var i = 0; i < items.length; i++) {
          if (items[i].type.indexOf('image') !== -1) {
            var file = items[i].getAsFile();
            handleNoticeFile(file);
            break;
          }
        }
      }
    });

    // Analyze button
    var analyzeBtn = document.getElementById('notice-analyze-btn');
    if (analyzeBtn) analyzeBtn.addEventListener('click', async function() {
      var textInput = document.getElementById('notice-text-input').value.trim();
      if (window._noticeFile) {
        analyzeBtn.innerHTML = '<span class="loading-spinner"></span> Analyzing…';
        analyzeBtn.disabled = true;
        try {
          var base64Data = await readFileAsBase64(window._noticeFile);
          var result = await analyzeNotice({
            type: 'image',
            content: base64Data.base64,
            mimeType: base64Data.mimeType
          });
          if (result) showNoticePreview(result);
        } catch(e) {
          AttendIQ.utils.showToast('Analysis failed: ' + e.message, 'error');
        }
        analyzeBtn.innerHTML = '<i class="fas fa-magic"></i> Analyze with AI';
        analyzeBtn.disabled = false;
      } else if (textInput) {
        analyzeBtn.innerHTML = '<span class="loading-spinner"></span> Analyzing…';
        analyzeBtn.disabled = true;
        await parseQuickMessage(textInput);
        analyzeBtn.innerHTML = '<i class="fas fa-magic"></i> Analyze with AI';
        analyzeBtn.disabled = false;
      } else {
        AttendIQ.utils.showToast('Upload an image or paste text first', 'warning');
      }
    });

    // Apply notice actions
    var applyBtn = document.getElementById('notice-apply-btn');
    if (applyBtn) applyBtn.addEventListener('click', applyNoticeActions);
  }

  var noticeFileRef = null;
  function handleNoticeFile(file) {
    window._noticeFile = file;
    if (file.type.startsWith('image/')) {
      var reader = new FileReader();
      reader.onload = function() {
        var preview = document.getElementById('notice-preview-area');
        var img = document.getElementById('notice-preview-img');
        img.src = reader.result;
        preview.classList.remove('hidden');
      };
      reader.readAsDataURL(file);
    }
    AttendIQ.utils.showToast('File loaded: ' + file.name, 'info');
  }

  return {
    init: init,
    sendMessage: sendMessage,
    parseQuickMessage: parseQuickMessage,
    analyzeNotice: analyzeNotice,
    fallbackChat: fallbackChat
  };
}());

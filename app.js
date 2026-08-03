/* ============================================================
   app.js — AttendIQ Core Application
   Data layer, schedule engine, router, dashboard, attendance,
   calendar, timetable, settings, demo data
   ============================================================ */

var AttendIQ = window.AttendIQ || {};

/* ============================================================
   CONSTANTS
   ============================================================ */
AttendIQ.KEYS = {
  PROFILE: 'iq_profile',
  SUBJECTS: 'iq_subjects',
  GROUPS: 'iq_groups',
  MY_GROUP: 'iq_myGroup',
  TIMETABLE: 'iq_timetable',
  OVERRIDES: 'iq_scheduleOverrides',
  HOLIDAYS: 'iq_holidays',
  ATTENDANCE: 'iq_attendance',
  ASSIGNMENTS: 'iq_assignments',
  NOTICES: 'iq_notices',
  GEMINI_KEY: 'iq_geminiKey',
  FIRST_RUN: 'iq_firstRun',
  SYLLABUS: 'iq_syllabus'
};

AttendIQ.DAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
AttendIQ.DAY_SHORT = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

/* ============================================================
   DATA LAYER
   ============================================================ */
AttendIQ.data = (function() {
  function load(key) {
    try { return JSON.parse(localStorage.getItem(key)) || null; } catch(e) { return null; }
  }
  function save(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }
  function generateId() {
    return '_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
  }

  // Profile
  function getProfile() { return load(AttendIQ.KEYS.PROFILE) || {}; }
  function saveProfile(data) { save(AttendIQ.KEYS.PROFILE, data); }

  // Subjects
  function getSubjects() { return load(AttendIQ.KEYS.SUBJECTS) || []; }
  function addSubject(name, code, color) {
    var list = getSubjects();
    var sub = { id: generateId(), name: name, code: code || '', color: color || '#6366f1' };
    list.push(sub);
    save(AttendIQ.KEYS.SUBJECTS, list);
    return sub;
  }
  function updateSubject(id, data) {
    var list = getSubjects();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) { Object.assign(list[i], data); break; }
    }
    save(AttendIQ.KEYS.SUBJECTS, list);
  }
  function deleteSubject(id) {
    save(AttendIQ.KEYS.SUBJECTS, getSubjects().filter(function(s) { return s.id !== id; }));
    // Also clean up timetable, attendance, overrides for this subject
    save(AttendIQ.KEYS.TIMETABLE, getTimetable().filter(function(t) { return t.subjectId !== id; }));
    save(AttendIQ.KEYS.ATTENDANCE, getAttendance().filter(function(a) { return a.subjectId !== id; }));
    save(AttendIQ.KEYS.OVERRIDES, getOverrides().filter(function(o) { return o.subjectId !== id; }));
  }

  // Groups
  function getGroups() { return load(AttendIQ.KEYS.GROUPS) || []; }
  function addGroup(name) {
    var list = getGroups();
    var g = { id: generateId(), name: name };
    list.push(g);
    save(AttendIQ.KEYS.GROUPS, list);
    return g;
  }
  function deleteGroup(id) {
    save(AttendIQ.KEYS.GROUPS, getGroups().filter(function(g) { return g.id !== id; }));
  }
  function getMyGroup() { return load(AttendIQ.KEYS.MY_GROUP) || ''; }
  function setMyGroup(gid) { save(AttendIQ.KEYS.MY_GROUP, gid); }

  // Timetable
  function getTimetable() { return load(AttendIQ.KEYS.TIMETABLE) || []; }
  function addTimetableEntry(day, slot, subjectId, groupId) {
    var list = getTimetable();
    var entry = { id: generateId(), day: day, slot: slot, subjectId: subjectId, groupId: groupId || null };
    list.push(entry);
    save(AttendIQ.KEYS.TIMETABLE, list);
    return entry;
  }
  function deleteTimetableEntry(id) {
    save(AttendIQ.KEYS.TIMETABLE, getTimetable().filter(function(t) { return t.id !== id; }));
  }

  // Holidays
  function getHolidays() { return load(AttendIQ.KEYS.HOLIDAYS) || []; }
  function addHoliday(name, startDate, endDate, type) {
    var list = getHolidays();
    var h = { id: generateId(), name: name, startDate: startDate, endDate: endDate || startDate, type: type || 'planned' };
    list.push(h);
    save(AttendIQ.KEYS.HOLIDAYS, list);
    return h;
  }
  function deleteHoliday(id) {
    save(AttendIQ.KEYS.HOLIDAYS, getHolidays().filter(function(h) { return h.id !== id; }));
  }

  // Attendance
  function getAttendance() { return load(AttendIQ.KEYS.ATTENDANCE) || []; }
  function markAttendance(subjectId, date, slot, status) {
    var list = getAttendance();
    // Remove existing record for same subject+date+slot
    list = list.filter(function(a) {
      return !(a.subjectId === subjectId && a.date === date && a.slot === slot);
    });
    if (status) {
      list.push({ subjectId: subjectId, date: date, slot: slot, status: status });
    }
    save(AttendIQ.KEYS.ATTENDANCE, list);
  }
  function getAttendanceForDate(date) {
    return getAttendance().filter(function(a) { return a.date === date; });
  }

  // Schedule Overrides
  function getOverrides() { return load(AttendIQ.KEYS.OVERRIDES) || []; }
  function addOverride(date, subjectId, action, slot) {
    var list = getOverrides();
    var o = { id: generateId(), date: date, subjectId: subjectId, action: action, slot: slot || null };
    list.push(o);
    save(AttendIQ.KEYS.OVERRIDES, list);
    return o;
  }
  function deleteOverride(id) {
    save(AttendIQ.KEYS.OVERRIDES, getOverrides().filter(function(o) { return o.id !== id; }));
  }

  // Assignments
  function getAssignments() { return load(AttendIQ.KEYS.ASSIGNMENTS) || []; }
  function saveAssignments(list) { save(AttendIQ.KEYS.ASSIGNMENTS, list); }

  // Notices
  function getNotices() { return load(AttendIQ.KEYS.NOTICES) || []; }
  function addNotice(notice) {
    var list = getNotices();
    notice.id = notice.id || generateId();
    notice.timestamp = notice.timestamp || new Date().toISOString();
    list.push(notice);
    save(AttendIQ.KEYS.NOTICES, list);
    return notice;
  }

  // Gemini Key
  function getGeminiKey() { return localStorage.getItem(AttendIQ.KEYS.GEMINI_KEY) || ''; }
  function setGeminiKey(key) { localStorage.setItem(AttendIQ.KEYS.GEMINI_KEY, key || ''); }

  // Export/Import
  function exportAll() {
    var data = {};
    Object.keys(AttendIQ.KEYS).forEach(function(k) {
      data[AttendIQ.KEYS[k]] = load(AttendIQ.KEYS[k]);
    });
    data[AttendIQ.KEYS.GEMINI_KEY] = getGeminiKey();
    return JSON.stringify(data, null, 2);
  }
  function importAll(jsonString) {
    try {
      var data = JSON.parse(jsonString);
      Object.keys(data).forEach(function(k) {
        if (k === AttendIQ.KEYS.GEMINI_KEY) {
          setGeminiKey(data[k]);
        } else {
          save(k, data[k]);
        }
      });
      return true;
    } catch(e) { return false; }
  }
  function resetAll() {
    Object.keys(AttendIQ.KEYS).forEach(function(k) {
      localStorage.removeItem(AttendIQ.KEYS[k]);
    });
  }

  return {
    load: load, save: save, generateId: generateId,
    getProfile: getProfile, saveProfile: saveProfile,
    getSubjects: getSubjects, addSubject: addSubject, updateSubject: updateSubject, deleteSubject: deleteSubject,
    getGroups: getGroups, addGroup: addGroup, deleteGroup: deleteGroup,
    getMyGroup: getMyGroup, setMyGroup: setMyGroup,
    getTimetable: getTimetable, addTimetableEntry: addTimetableEntry, deleteTimetableEntry: deleteTimetableEntry,
    getHolidays: getHolidays, addHoliday: addHoliday, deleteHoliday: deleteHoliday,
    getAttendance: getAttendance, markAttendance: markAttendance, getAttendanceForDate: getAttendanceForDate,
    getOverrides: getOverrides, addOverride: addOverride, deleteOverride: deleteOverride,
    getAssignments: getAssignments, saveAssignments: saveAssignments,
    getNotices: getNotices, addNotice: addNotice,
    getGeminiKey: getGeminiKey, setGeminiKey: setGeminiKey,
    exportAll: exportAll, importAll: importAll, resetAll: resetAll
  };
}());

/* ============================================================
   UTILITY FUNCTIONS
   ============================================================ */
AttendIQ.utils = (function() {
  function showToast(message, type) {
    type = type || 'info';
    var icons = { success: 'fa-check-circle', error: 'fa-exclamation-circle', info: 'fa-info-circle', warning: 'fa-exclamation-triangle' };
    var container = document.getElementById('toast-container');
    var toast = document.createElement('div');
    toast.className = 'toast ' + type;
    toast.innerHTML = '<i class="fas ' + (icons[type] || icons.info) + '"></i><span>' + message + '</span>';
    container.appendChild(toast);
    setTimeout(function() {
      toast.classList.add('toast-fadeout');
      setTimeout(function() { toast.remove(); }, 300);
    }, 3000);
  }

  function showModal(modalId) {
    document.getElementById('modal-overlay').classList.remove('hidden');
    // Hide all modals first
    document.querySelectorAll('.modal').forEach(function(m) { m.classList.add('hidden'); });
    var modal = document.getElementById(modalId);
    if (modal) {
      modal.classList.remove('hidden');
      setTimeout(function() {
        var firstInput = modal.querySelector('input[type="text"], input[type="date"], textarea, select');
        if (firstInput) { firstInput.focus(); firstInput.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      }, 300);
    }
  }

  function hideModal() {
    document.getElementById('modal-overlay').classList.add('hidden');
    document.querySelectorAll('.modal').forEach(function(m) { m.classList.add('hidden'); });
  }

  function formatDate(date) {
    if (typeof date === 'string') date = new Date(date + 'T00:00:00');
    var y = date.getFullYear();
    var m = String(date.getMonth() + 1).padStart(2, '0');
    var d = String(date.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
  }

  function parseDate(str) {
    return new Date(str + 'T00:00:00');
  }

  function dayName(date) {
    if (typeof date === 'string') date = new Date(date + 'T00:00:00');
    return AttendIQ.DAYS[date.getDay()];
  }

  function dayNameShort(date) {
    if (typeof date === 'string') date = new Date(date + 'T00:00:00');
    return AttendIQ.DAY_SHORT[date.getDay()];
  }

  function debounce(fn, delay) {
    var timer;
    return function() {
      var args = arguments; var ctx = this;
      clearTimeout(timer);
      timer = setTimeout(function() { fn.apply(ctx, args); }, delay);
    };
  }

  function animateNumber(element, from, to, duration) {
    duration = duration || 800;
    var start = null;
    function step(timestamp) {
      if (!start) start = timestamp;
      var progress = Math.min((timestamp - start) / duration, 1);
      var val = from + (to - from) * easeOutQuad(progress);
      element.textContent = Math.round(val) + '%';
      if (progress < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  function easeOutQuad(t) { return t * (2 - t); }

  function relativeDate(dateStr) {
    var now = new Date(); now.setHours(0,0,0,0);
    var d = new Date(dateStr + 'T00:00:00'); d.setHours(0,0,0,0);
    var diff = Math.round((d - now) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Tomorrow';
    if (diff === -1) return 'Yesterday';
    if (diff > 0 && diff <= 7) return 'In ' + diff + ' days';
    if (diff < 0 && diff >= -7) return Math.abs(diff) + ' days ago';
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  }

  function relativeDatetime(dateStr, timeStr) {
    var now = new Date();
    var d = new Date(dateStr + 'T' + (timeStr || '23:59'));
    var diff = d - now;
    var days = Math.ceil(diff / 86400000);
    if (days < 0) return 'Overdue by ' + Math.abs(days) + 'd';
    if (days === 0) return 'Due today';
    if (days === 1) return 'Due tomorrow';
    return 'Due in ' + days + 'd';
  }

  function getSubjectById(id) {
    return AttendIQ.data.getSubjects().find(function(s) { return s.id === id; }) || null;
  }

  function getGroupById(id) {
    return AttendIQ.data.getGroups().find(function(g) { return g.id === id; }) || null;
  }

  // Date iteration helper
  function forEachDate(startStr, endStr, callback) {
    var d = new Date(startStr + 'T00:00:00');
    var end = new Date(endStr + 'T00:00:00');
    while (d <= end) {
      callback(formatDate(d));
      d.setDate(d.getDate() + 1);
    }
  }

  return {
    showToast: showToast, showModal: showModal, hideModal: hideModal,
    formatDate: formatDate, parseDate: parseDate,
    dayName: dayName, dayNameShort: dayNameShort,
    debounce: debounce, animateNumber: animateNumber,
    relativeDate: relativeDate, relativeDatetime: relativeDatetime,
    getSubjectById: getSubjectById, getGroupById: getGroupById,
    forEachDate: forEachDate
  };
}());

/* ============================================================
   SCHEDULE ENGINE
   ============================================================ */
AttendIQ.schedule = (function() {
  var u = AttendIQ.utils;
  var d = AttendIQ.data;

  function isHoliday(dateStr) {
    var holidays = d.getHolidays();
    for (var i = 0; i < holidays.length; i++) {
      var h = holidays[i];
      if (dateStr >= h.startDate && dateStr <= h.endDate) return h;
    }
    return null;
  }

  function getClassesForDate(dateStr) {
    var dayOfWeek = u.dayName(dateStr);
    if (dayOfWeek === 'Sunday') return [];

    var holiday = isHoliday(dateStr);
    var timetable = d.getTimetable();
    var myGroup = d.getMyGroup();
    var overrides = d.getOverrides();
    var subjects = d.getSubjects();
    var attendance = d.getAttendanceForDate(dateStr);

    // Regular classes for this day
    var classes = timetable.filter(function(t) {
      if (t.day !== dayOfWeek) return false;
      if (t.groupId && t.groupId !== myGroup) return false;
      return true;
    });

    // Check for cancellations
    var cancelledOverrides = overrides.filter(function(o) {
      return o.date === dateStr && o.action === 'cancelled';
    });

    // Check for extra classes
    var extraOverrides = overrides.filter(function(o) {
      return o.date === dateStr && o.action === 'extra';
    });

    // Build result
    var result = [];

    classes.forEach(function(cls) {
      var sub = subjects.find(function(s) { return s.id === cls.subjectId; });
      var isCancelled = cancelledOverrides.some(function(o) { return o.subjectId === cls.subjectId; });
      var attRecord = attendance.find(function(a) { return a.subjectId === cls.subjectId && a.slot === cls.slot; });

      var status = 'none';
      if (holiday) status = 'holiday';
      else if (isCancelled) status = 'cancelled';
      else if (attRecord) status = attRecord.status;

      result.push({
        subjectId: cls.subjectId,
        subjectName: sub ? sub.name : 'Unknown',
        subjectCode: sub ? sub.code : '',
        slot: cls.slot,
        color: sub ? sub.color : '#6366f1',
        groupId: cls.groupId,
        status: status,
        timetableId: cls.id
      });
    });

    // Add extra classes
    extraOverrides.forEach(function(o) {
      var sub = subjects.find(function(s) { return s.id === o.subjectId; });
      var attRecord = attendance.find(function(a) { return a.subjectId === o.subjectId && a.slot === o.slot; });
      result.push({
        subjectId: o.subjectId,
        subjectName: sub ? sub.name : 'Unknown',
        subjectCode: sub ? sub.code : '',
        slot: o.slot || '00:00',
        color: sub ? sub.color : '#6366f1',
        groupId: null,
        status: attRecord ? attRecord.status : (holiday ? 'holiday' : 'none'),
        isExtra: true
      });
    });

    // Sort by slot
    result.sort(function(a, b) { return a.slot.localeCompare(b.slot); });
    return result;
  }

  function getTotalHeldClasses(subjectId) {
    var profile = d.getProfile();
    var today = u.formatDate(new Date());
    var start = profile.semesterStart || today;
    var end = today < (profile.semesterEnd || today) ? today : (profile.semesterEnd || today);
    var timetable = d.getTimetable();
    var myGroup = d.getMyGroup();
    var overrides = d.getOverrides();

    var count = 0;

    // Count regular scheduled classes
    var currentDate = new Date(start + 'T00:00:00');
    var endDate = new Date(end + 'T00:00:00');

    while (currentDate <= endDate) {
      var dateStr = u.formatDate(currentDate);
      var dayOfWeek = u.dayName(dateStr);

      if (dayOfWeek !== 'Sunday') {
        var holiday = isHoliday(dateStr);
        var dayClasses = timetable.filter(function(t) {
          if (t.day !== dayOfWeek) return false;
          if (t.groupId && t.groupId !== myGroup) return false;
          return t.subjectId === subjectId;
        });

        dayClasses.forEach(function(cls) {
          if (holiday) return; // Holiday = not held
          var isCancelled = overrides.some(function(o) {
            return o.date === dateStr && o.subjectId === subjectId && o.action === 'cancelled';
          });
          if (!isCancelled) count++;
        });

        // Extra classes
        var extras = overrides.filter(function(o) {
          return o.date === dateStr && o.subjectId === subjectId && o.action === 'extra';
        });
        if (!holiday) count += extras.length;
      }

      currentDate.setDate(currentDate.getDate() + 1);
    }

    return count;
  }

  function getAttendedClasses(subjectId) {
    var attendance = d.getAttendance();
    return attendance.filter(function(a) {
      return a.subjectId === subjectId && a.status === 'present';
    }).length;
  }

  function getAttendancePercentage(subjectId) {
    var total = getTotalHeldClasses(subjectId);
    var attended = getAttendedClasses(subjectId);
    if (total === 0) return 100;
    return (attended / total) * 100;
  }

  function getCanSkip(subjectId, threshold) {
    threshold = (threshold || 75) / 100;
    var total = getTotalHeldClasses(subjectId);
    var attended = getAttendedClasses(subjectId);
    // attended / (total + skip) >= threshold => skip <= (attended - threshold*total) / threshold
    var canSkip = Math.floor((attended - threshold * total) / threshold);
    return Math.max(0, canSkip);
  }

  function getMustAttend(subjectId, threshold) {
    threshold = (threshold || 75) / 100;
    var total = getTotalHeldClasses(subjectId);
    var attended = getAttendedClasses(subjectId);
    if (attended / total >= threshold) return 0;
    // (attended + x) / (total + x) >= threshold => x >= (threshold*total - attended) / (1 - threshold)
    var must = Math.ceil((threshold * total - attended) / (1 - threshold));
    return Math.max(0, must);
  }

  function getProjectedPercentage(subjectId, skipCount) {
    var total = getTotalHeldClasses(subjectId);
    var attended = getAttendedClasses(subjectId);
    var projectedTotal = total + skipCount;
    if (projectedTotal === 0) return 100;
    return (attended / projectedTotal) * 100;
  }

  function getOverallPercentage() {
    var subjects = d.getSubjects();
    if (subjects.length === 0) return 0;
    var totalHeld = 0, totalAttended = 0;
    subjects.forEach(function(sub) {
      totalHeld += getTotalHeldClasses(sub.id);
      totalAttended += getAttendedClasses(sub.id);
    });
    if (totalHeld === 0) return 100;
    return (totalAttended / totalHeld) * 100;
  }

  function getRemainingClassesInSemester(subjectId) {
    var profile = d.getProfile();
    var today = u.formatDate(new Date());
    var semEnd = profile.semesterEnd || today;
    if (today >= semEnd) return 0;
    var timetable = d.getTimetable();
    var myGroup = d.getMyGroup();
    var count = 0;

    var currentDate = new Date(today + 'T00:00:00');
    currentDate.setDate(currentDate.getDate() + 1); // Start from tomorrow
    var endDate = new Date(semEnd + 'T00:00:00');

    while (currentDate <= endDate) {
      var dateStr = u.formatDate(currentDate);
      var dayOfWeek = u.dayName(dateStr);
      if (dayOfWeek !== 'Sunday' && !isHoliday(dateStr)) {
        count += timetable.filter(function(t) {
          if (t.day !== dayOfWeek) return false;
          if (t.groupId && t.groupId !== myGroup) return false;
          return t.subjectId === subjectId;
        }).length;
      }
      currentDate.setDate(currentDate.getDate() + 1);
    }
    return count;
  }

  return {
    isHoliday: isHoliday,
    getClassesForDate: getClassesForDate,
    getTotalHeldClasses: getTotalHeldClasses,
    getAttendedClasses: getAttendedClasses,
    getAttendancePercentage: getAttendancePercentage,
    getCanSkip: getCanSkip,
    getMustAttend: getMustAttend,
    getProjectedPercentage: getProjectedPercentage,
    getOverallPercentage: getOverallPercentage,
    getRemainingClassesInSemester: getRemainingClassesInSemester
  };
}());

/* ============================================================
   ROUTER
   ============================================================ */
AttendIQ.router = (function() {
  var current = 'dashboard';

  function navigate(viewName) {
    current = viewName;
    // Update views
    document.querySelectorAll('.view').forEach(function(v) { v.classList.remove('active'); });
    var target = document.getElementById('view-' + viewName);
    if (target) target.classList.add('active');

    // Update tabs
    document.querySelectorAll('.nav-btn').forEach(function(btn) { btn.classList.remove('active'); });
    var tab = document.getElementById('tab-' + viewName);
    if (tab) tab.classList.add('active');

    // Render view
    switch (viewName) {
      case 'dashboard': AttendIQ.dashboard.render(); break;
      case 'attendance': AttendIQ.attendance.render(); break;
      case 'calendar': AttendIQ.calendar.render(); break;
      case 'timetable': AttendIQ.timetable.render(); break;
      case 'assignments': if (AttendIQ.assignments) AttendIQ.assignments.render(); break;
      case 'syllabus': if (AttendIQ.syllabus) AttendIQ.syllabus.render(); break;
      case 'settings': AttendIQ.settings.render(); break;
    }

    // Update hash
    window.location.hash = viewName;
  }

  function init() {
    document.querySelectorAll('.nav-btn').forEach(function(btn) {
      btn.addEventListener('click', function() {
        navigate(btn.dataset.tab);
      });
    });
    // Hash routing
    var hash = window.location.hash.replace('#', '');
    if (hash && document.getElementById('view-' + hash)) {
      navigate(hash);
    } else {
      navigate('dashboard');
    }
    
    window.addEventListener('hashchange', function() {
      var h = window.location.hash.replace('#', '');
      if (h && h !== current) navigate(h);
    });
  }

  return { navigate: navigate, init: init, getCurrent: function() { return current; } };
}());

/* ============================================================
   DASHBOARD
   ============================================================ */
AttendIQ.dashboard = (function() {
  var u = AttendIQ.utils;
  var d = AttendIQ.data;
  var s = AttendIQ.schedule;

  function render() {
    var profile = d.getProfile();
    var subjects = d.getSubjects();
    var threshold = profile.threshold || 75;
    var today = u.formatDate(new Date());

    // --- Overall ring ---
    var overallPct = s.getOverallPercentage();
    var ringEl = document.getElementById('overall-ring');
    var pctEl = document.getElementById('overall-pct');
    if (ringEl && AttendIQ.charts) {
      AttendIQ.charts.renderProgressRing(ringEl, overallPct, { threshold: threshold });
    }
    if (pctEl) u.animateNumber(pctEl, 0, overallPct, 800);

    // --- Quick stats ---
    var totalHeld = 0;
    subjects.forEach(function(sub) { totalHeld += s.getTotalHeldClasses(sub.id); });
    var daysLeft = 0;
    if (profile.semesterEnd) {
      daysLeft = Math.max(0, Math.ceil((new Date(profile.semesterEnd + 'T00:00:00') - new Date()) / 86400000));
    }
    var atRisk = subjects.filter(function(sub) { return s.getAttendancePercentage(sub.id) < threshold; }).length;

    document.getElementById('stat-subjects').textContent = subjects.length;
    document.getElementById('stat-classes').textContent = totalHeld;
    document.getElementById('stat-days-left').textContent = daysLeft;
    document.getElementById('stat-at-risk').textContent = atRisk;
    if (atRisk > 0) {
      document.getElementById('stat-at-risk').style.color = '#f43f5e';
    } else {
      document.getElementById('stat-at-risk').style.color = '';
    }

    // --- Today's date label ---
    var todayLabel = document.getElementById('today-date-label');
    if (todayLabel) {
      var now = new Date();
      todayLabel.textContent = now.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
    }

    // --- Today's schedule ---
    var todayClasses = s.getClassesForDate(today);
    var todayContainer = document.getElementById('today-schedule');
    if (todayContainer) {
      if (todayClasses.length === 0) {
        var holiday = s.isHoliday(today);
        todayContainer.innerHTML = '<div class="empty-state"><i class="fas fa-' + (holiday ? 'umbrella-beach' : 'calendar-check') + '"></i><p>' + (holiday ? 'Holiday: ' + holiday.name + ' 🎉' : 'No classes today!') + '</p></div>';
      } else {
        todayContainer.innerHTML = todayClasses.map(function(cls) {
          var statusClass = 'status-' + cls.status;
          var statusLabel = cls.status === 'none' ? '—' : cls.status.charAt(0).toUpperCase() + cls.status.slice(1);
          return '<div class="today-class-item">' +
            '<div class="today-class-dot" style="background:' + cls.color + '"></div>' +
            '<div class="today-class-info">' +
              '<div class="today-class-name">' + cls.subjectName + (cls.isExtra ? ' <span style="font-size:10px;color:var(--warning)">(Extra)</span>' : '') + '</div>' +
              '<div class="today-class-time">' + formatSlot(cls.slot) + '</div>' +
            '</div>' +
            '<span class="today-class-status ' + statusClass + '">' + statusLabel + '</span>' +
          '</div>';
        }).join('');
      }
    }

    // --- Subject cards ---
    var cardsContainer = document.getElementById('subject-cards');
    if (cardsContainer) {
      if (subjects.length === 0) {
        cardsContainer.innerHTML = '<div class="empty-state"><i class="fas fa-book"></i><p>No subjects added yet. Go to Settings to add subjects.</p></div>';
      } else {
        cardsContainer.innerHTML = subjects.map(function(sub) {
          var pct = s.getAttendancePercentage(sub.id);
          var attended = s.getAttendedClasses(sub.id);
          var held = s.getTotalHeldClasses(sub.id);
          var canSkip = s.getCanSkip(sub.id, threshold);
          var mustAttend = s.getMustAttend(sub.id, threshold);
          var riskClass = pct >= threshold + 5 ? 'risk-safe' : (pct >= threshold ? 'risk-warning' : 'risk-danger');
          var riskLabel = pct >= threshold + 5 ? '🟢 Safe' : (pct >= threshold ? '🟡 Warning' : '🔴 Danger');

          var barColor = pct >= threshold + 5 ? 'var(--safe)' : (pct >= threshold ? 'var(--warning)' : 'var(--danger)');

          var skipInfo = '';
          if (mustAttend > 0) {
            skipInfo = '<span class="subject-skip-info must-attend">Must attend ' + mustAttend + ' more</span>';
          } else if (canSkip > 0) {
            skipInfo = '<span class="subject-skip-info can-skip">Can skip ' + canSkip + '</span>';
          }

          return '<div class="subject-card" style="border-left-color:' + sub.color + '">' +
            '<div class="subject-card-top">' +
              '<div><span class="subject-card-name">' + sub.name + '</span> <span class="subject-card-code">' + (sub.code || '') + '</span></div>' +
              '<span class="risk-badge ' + riskClass + '">' + riskLabel + '</span>' +
            '</div>' +
            '<div class="subject-progress-wrap">' +
              '<div class="subject-progress-bar" style="width:' + Math.min(100, pct) + '%;background:' + barColor + '"></div>' +
            '</div>' +
            '<div class="subject-card-stats">' +
              '<span class="subject-stat"><strong>' + pct.toFixed(1) + '%</strong></span>' +
              '<span class="subject-stat">' + attended + '/' + held + ' classes</span>' +
              skipInfo +
            '</div>' +
          '</div>';
        }).join('');
      }
    }

    // --- Upcoming assignments ---
    if (AttendIQ.assignments && AttendIQ.assignments.renderWidget) {
      AttendIQ.assignments.renderWidget();
    }
  }

  function formatSlot(slot) {
    if (!slot) return '';
    var parts = slot.split(':');
    var h = parseInt(parts[0]);
    var m = parts[1] || '00';
    var ampm = h >= 12 ? 'PM' : 'AM';
    if (h > 12) h -= 12;
    if (h === 0) h = 12;
    return h + ':' + m + ' ' + ampm;
  }

  return { render: render, formatSlot: formatSlot };
}());

/* ============================================================
   MARK ATTENDANCE
   ============================================================ */
AttendIQ.attendance = (function() {
  var u = AttendIQ.utils;
  var d = AttendIQ.data;
  var s = AttendIQ.schedule;
  var currentDate = u.formatDate(new Date());

  function render(dateStr) {
    if (dateStr) currentDate = dateStr;
    var dateInput = document.getElementById('att-date-picker');
    if (dateInput) dateInput.value = currentDate;

    var dayLabel = document.getElementById('att-day-label');
    if (dayLabel) {
      dayLabel.textContent = u.dayName(currentDate) + ', ' + u.relativeDate(currentDate);
    }

    // Holiday banner
    var holiday = s.isHoliday(currentDate);
    var banner = document.getElementById('att-holiday-banner');
    var bannerName = document.getElementById('att-holiday-name');
    if (banner) {
      if (holiday) {
        banner.classList.remove('hidden');
        if (bannerName) bannerName.textContent = holiday.name + ' (' + holiday.type + ')';
      } else {
        banner.classList.add('hidden');
      }
    }

    // Classes for this date
    var classes = s.getClassesForDate(currentDate);
    var container = document.getElementById('att-class-list');
    if (!container) return;

    if (classes.length === 0) {
      var dayOfWeek = u.dayName(currentDate);
      var msg = dayOfWeek === 'Sunday' ? "It's Sunday! No classes." : (holiday ? 'Holiday: ' + holiday.name : 'No classes scheduled.');
      container.innerHTML = '<div class="att-empty"><i class="fas fa-calendar-check"></i><p>' + msg + '</p></div>';
      return;
    }

    container.innerHTML = classes.map(function(cls, idx) {
      var isP = cls.status === 'present';
      var isA = cls.status === 'absent';
      var isC = cls.status === 'cancelled' || cls.status === 'holiday';

      return '<div class="att-class-item" style="border-left-color:' + cls.color + '" data-idx="' + idx + '">' +
        '<div class="att-class-item-top">' +
          '<div class="att-class-info">' +
            '<span class="att-class-name">' + cls.subjectName + (cls.isExtra ? ' (Extra)' : '') + '</span>' +
            '<span class="att-class-time">' + AttendIQ.dashboard.formatSlot(cls.slot) + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="att-status-btns">' +
          '<button class="att-status-btn present-btn' + (isP ? ' active' : '') + '" data-subject="' + cls.subjectId + '" data-slot="' + cls.slot + '" data-status="present">✅ Present</button>' +
          '<button class="att-status-btn absent-btn' + (isA ? ' active' : '') + '" data-subject="' + cls.subjectId + '" data-slot="' + cls.slot + '" data-status="absent">❌ Absent</button>' +
          '<button class="att-status-btn cancelled-btn' + (isC ? ' active' : '') + '" data-subject="' + cls.subjectId + '" data-slot="' + cls.slot + '" data-status="cancelled">🚫 Cancelled</button>' +
        '</div>' +
      '</div>';
    }).join('');

    // Attach status button listeners
    container.querySelectorAll('.att-status-btn').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var subId = btn.dataset.subject;
        var slot = btn.dataset.slot;
        var status = btn.dataset.status;
        d.markAttendance(subId, currentDate, slot, status);
        // Update UI
        var parent = btn.closest('.att-status-btns');
        parent.querySelectorAll('.att-status-btn').forEach(function(b) { b.classList.remove('active'); });
        btn.classList.add('active');
        u.showToast('Marked ' + status, 'success');
      });
    });
  }

  function init() {
    var dateInput = document.getElementById('att-date-picker');
    if (dateInput) {
      dateInput.addEventListener('change', function() {
        currentDate = dateInput.value;
        render();
      });
    }

    var prevBtn = document.getElementById('att-prev-day');
    var nextBtn = document.getElementById('att-next-day');
    if (prevBtn) prevBtn.addEventListener('click', function() {
      var d = u.parseDate(currentDate);
      d.setDate(d.getDate() - 1);
      currentDate = u.formatDate(d);
      render();
    });
    if (nextBtn) nextBtn.addEventListener('click', function() {
      var dt = u.parseDate(currentDate);
      dt.setDate(dt.getDate() + 1);
      currentDate = u.formatDate(dt);
      render();
    });

    // Bulk actions
    var bulkPresent = document.getElementById('att-bulk-present');
    if (bulkPresent) bulkPresent.addEventListener('click', function() {
      var classes = s.getClassesForDate(currentDate);
      classes.forEach(function(cls) {
        if (cls.status !== 'holiday' && cls.status !== 'cancelled') {
          d.markAttendance(cls.subjectId, currentDate, cls.slot, 'present');
        }
      });
      render();
      u.showToast('All marked present ✅', 'success');
    });

    var bulkAbsent = document.getElementById('att-bulk-absent');
    if (bulkAbsent) bulkAbsent.addEventListener('click', function() {
      var classes = s.getClassesForDate(currentDate);
      classes.forEach(function(cls) {
        if (cls.status !== 'holiday' && cls.status !== 'cancelled') {
          d.markAttendance(cls.subjectId, currentDate, cls.slot, 'absent');
        }
      });
      render();
      u.showToast('All marked absent ❌', 'info');
    });

    // Mark as holiday
    var markHolidayBtn = document.getElementById('att-mark-holiday-btn');
    if (markHolidayBtn) markHolidayBtn.addEventListener('click', function() {
      document.getElementById('mark-holiday-name').value = '';
      u.showModal('modal-mark-holiday');
    });

    var markHolidaySave = document.getElementById('mark-holiday-save-btn');
    if (markHolidaySave) markHolidaySave.addEventListener('click', function() {
      var name = document.getElementById('mark-holiday-name').value || 'Holiday';
      var type = document.getElementById('mark-holiday-type').value;
      d.addHoliday(name, currentDate, currentDate, type);
      u.hideModal();
      render();
      u.showToast('Holiday added: ' + name, 'success');
    });
  }

  return { render: render, init: init, getCurrentDate: function() { return currentDate; } };
}());

/* ============================================================
   CALENDAR
   ============================================================ */
AttendIQ.calendar = (function() {
  var u = AttendIQ.utils;
  var d = AttendIQ.data;
  var s = AttendIQ.schedule;
  var calYear, calMonth;

  function render(year, month) {
    var now = new Date();
    calYear = year || calYear || now.getFullYear();
    calMonth = month !== undefined ? month : (calMonth !== undefined ? calMonth : now.getMonth());

    // Header
    var label = document.getElementById('calendar-month-label');
    if (label) {
      var monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
      label.textContent = monthNames[calMonth] + ' ' + calYear;
    }

    // Grid
    var grid = document.getElementById('calendar-grid');
    if (!grid) return;

    var firstDay = new Date(calYear, calMonth, 1);
    var lastDay = new Date(calYear, calMonth + 1, 0);
    var startDay = (firstDay.getDay() + 6) % 7; // Monday = 0

    var today = u.formatDate(new Date());
    var attendance = d.getAttendance();

    var html = '';
    // Empty cells before first day
    for (var e = 0; e < startDay; e++) {
      html += '<div class="cal-day other-month"></div>';
    }

    for (var day = 1; day <= lastDay.getDate(); day++) {
      var dateStr = calYear + '-' + String(calMonth + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0');
      var isToday = dateStr === today;
      var holiday = s.isHoliday(dateStr);
      var dayAtt = attendance.filter(function(a) { return a.date === dateStr; });
      var hasPresent = dayAtt.some(function(a) { return a.status === 'present'; });
      var hasAbsent = dayAtt.some(function(a) { return a.status === 'absent'; });
      var hasCancelled = dayAtt.some(function(a) { return a.status === 'cancelled'; });

      var classes = 'cal-day';
      if (isToday) classes += ' today';
      if (holiday) classes += ' holiday-day';

      var dots = '';
      if (holiday) dots += '<span class="cal-dot holiday"></span>';
      if (hasPresent) dots += '<span class="cal-dot present"></span>';
      if (hasAbsent) dots += '<span class="cal-dot absent"></span>';
      if (hasCancelled) dots += '<span class="cal-dot cancelled"></span>';
      if (!dots && dateStr > today) dots = '';

      html += '<div class="' + classes + '" data-date="' + dateStr + '">' +
        '<span class="cal-day-num">' + day + '</span>' +
        '<div class="cal-day-dots">' + dots + '</div>' +
      '</div>';
    }

    grid.innerHTML = html;

    // Click handlers
    grid.querySelectorAll('.cal-day[data-date]').forEach(function(cell) {
      cell.addEventListener('click', function() {
        grid.querySelectorAll('.cal-day').forEach(function(c) { c.classList.remove('selected'); });
        cell.classList.add('selected');
        showDayDetail(cell.dataset.date);
      });
    });

    // Holiday planner
    renderPlanner();
  }

  function showDayDetail(dateStr) {
    var detail = document.getElementById('calendar-day-detail');
    if (!detail) return;
    detail.classList.remove('hidden');

    var classes = s.getClassesForDate(dateStr);
    var holiday = s.isHoliday(dateStr);

    var html = '<div class="cal-detail-title">' + u.dayName(dateStr) + ', ' + new Date(dateStr + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'long' }) + '</div>';

    if (holiday) {
      html += '<div class="cal-detail-item"><i class="fas fa-umbrella-beach" style="color:var(--holiday)"></i> ' + holiday.name + ' (' + holiday.type + ')</div>';
    }

    if (classes.length === 0 && !holiday) {
      html += '<div class="cal-detail-item" style="color:var(--text-muted)">No classes</div>';
    } else {
      classes.forEach(function(cls) {
        var statusEmoji = cls.status === 'present' ? '✅' : (cls.status === 'absent' ? '❌' : (cls.status === 'cancelled' ? '🚫' : (cls.status === 'holiday' ? '🏖️' : '⬜')));
        html += '<div class="cal-detail-item">' +
          '<div class="today-class-dot" style="background:' + cls.color + ';width:8px;height:8px"></div>' +
          '<span>' + cls.subjectName + ' (' + AttendIQ.dashboard.formatSlot(cls.slot) + ')</span>' +
          '<span style="margin-left:auto">' + statusEmoji + '</span>' +
        '</div>';
      });
    }

    // Quick link to mark attendance for this date
    html += '<button class="btn-ghost-sm" style="margin-top:10px" onclick="AttendIQ.attendance.render(\'' + dateStr + '\');AttendIQ.router.navigate(\'attendance\')"><i class="fas fa-edit"></i> Mark Attendance</button>';

    detail.innerHTML = html;
  }

  function renderPlanner() {
    var select = document.getElementById('planner-subject');
    if (!select) return;
    var subjects = d.getSubjects();
    var profile = d.getProfile();
    var threshold = profile.threshold || 75;

    select.innerHTML = subjects.map(function(sub) {
      return '<option value="' + sub.id + '">' + sub.name + '</option>';
    }).join('');

    var slider = document.getElementById('planner-skip-slider');
    var valDisplay = document.getElementById('planner-skip-val');
    var resultDiv = document.getElementById('planner-result');

    function updatePlanner() {
      var subId = select.value;
      var skipN = parseInt(slider.value) || 0;
      valDisplay.textContent = skipN;

      if (!subId) { resultDiv.innerHTML = ''; return; }

      var pct = s.getAttendancePercentage(subId);
      var projected = s.getProjectedPercentage(subId, skipN);
      var canSkip = s.getCanSkip(subId, threshold);

      var safeEmoji = projected >= threshold ? '🟢' : '🔴';
      var safeText = projected >= threshold ? 'You\'ll be safe!' : 'You\'ll fall below ' + threshold + '%!';

      resultDiv.innerHTML =
        '<div style="margin-bottom:6px"><strong>Current:</strong> ' + pct.toFixed(1) + '%</div>' +
        '<div style="margin-bottom:6px"><strong>After skipping ' + skipN + ':</strong> ' + projected.toFixed(1) + '% ' + safeEmoji + '</div>' +
        '<div style="margin-bottom:6px">' + safeText + '</div>' +
        '<div><strong>Max safe skips:</strong> ' + canSkip + ' classes</div>';
    }

    select.addEventListener('change', updatePlanner);
    slider.addEventListener('input', updatePlanner);
    updatePlanner();
  }

  function init() {
    var prevBtn = document.getElementById('calendar-prev');
    var nextBtn = document.getElementById('calendar-next');
    if (prevBtn) prevBtn.addEventListener('click', function() {
      calMonth--;
      if (calMonth < 0) { calMonth = 11; calYear--; }
      render();
    });
    if (nextBtn) nextBtn.addEventListener('click', function() {
      calMonth++;
      if (calMonth > 11) { calMonth = 0; calYear++; }
      render();
    });
  }

  return { render: render, init: init };
}());

/* ============================================================
   TIMETABLE
   ============================================================ */
AttendIQ.timetable = (function() {
  var u = AttendIQ.utils;
  var d = AttendIQ.data;
  var DAYS_USED = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  var mode = 'view';

  function renderView() {
    var timetable = d.getTimetable();
    var subjects = d.getSubjects();
    var groups = d.getGroups();

    var grid = document.getElementById('tt-grid');
    if (!grid) return;
    grid.className = 'tt-view-wrap';

    var html = '<div class="tt-view-cards">';
    DAYS_USED.forEach(function(day) {
      var dayClasses = timetable.filter(function(t) { return t.day === day; });
      dayClasses.sort(function(a, b) { return a.slot.localeCompare(b.slot); });
      
      html += '<div class="tt-day-card">';
      html += '<div class="tt-day-card-header">';
      html += '<span>' + day + '</span>';
      html += '<span class="tt-day-count">' + dayClasses.length + ' Classes</span>';
      html += '</div>';
      
      html += '<div class="tt-day-classes">';
      if (dayClasses.length === 0) {
        html += '<div class="tt-no-class">No classes scheduled</div>';
      } else {
        dayClasses.forEach(function(entry) {
          var sub = subjects.find(function(s) { return s.id === entry.subjectId; });
          var grp = entry.groupId ? groups.find(function(g) { return g.id === entry.groupId; }) : null;
          var groupLabel = grp ? grp.name : '';
          var color = sub ? sub.color : '#6366f1';
          
          html += '<div class="tt-view-class">';
          html += '<div class="tt-view-dot" style="background:' + color + '"></div>';
          html += '<div class="tt-view-info">';
          html += '<div class="tt-view-name">' + (sub ? sub.name : '?') + '</div>';
          var meta = [];
          if (sub && sub.code) meta.push(sub.code);
          if (groupLabel) meta.push(groupLabel);
          if (meta.length > 0) html += '<div class="tt-view-meta">' + meta.join(' • ') + '</div>';
          html += '</div>';
          html += '<div class="tt-view-time">' + formatSlot12(entry.slot) + '</div>';
          html += '</div>';
        });
      }
      html += '</div></div>';
    });
    html += '</div>';
    grid.innerHTML = html;
  }

  function renderGrid() {
    var timetable = d.getTimetable();
    var subjects = d.getSubjects();
    var groups = d.getGroups();
    var myGroup = d.getMyGroup();

    var grid = document.getElementById('tt-grid');
    if (!grid) return;
    grid.className = 'tt-grid';

    var html = '';
    // Header row
    html += '<div class="tt-header-cell"></div>';
    DAYS_USED.forEach(function(day) {
      html += '<div class="tt-header-cell">' + day.substr(0, 3) + '</div>';
    });

    // Time slot rows
    TIME_SLOTS.forEach(function(slot) {
      html += '<div class="tt-time-cell">' + formatSlot12(slot) + '</div>';

      DAYS_USED.forEach(function(day) {
        var entry = timetable.find(function(t) {
          return t.day === day && t.slot === slot;
        });

        if (entry) {
          var sub = subjects.find(function(s) { return s.id === entry.subjectId; });
          var groupLabel = '';
          if (entry.groupId) {
            var grp = groups.find(function(g) { return g.id === entry.groupId; });
            groupLabel = grp ? grp.name : '';
          }
          html += '<div class="tt-cell has-class" style="background:' + (sub ? sub.color : '#6366f1') + '22;border-color:' + (sub ? sub.color : '#6366f1') + '55">' +
            '<span class="tt-class-pill" style="color:' + (sub ? sub.color : '#fff') + '">' + (sub ? sub.name : '?') + '</span>' +
            (groupLabel ? '<span class="tt-class-code">' + groupLabel + '</span>' : '') +
            '<button class="delete-tt-btn" data-id="' + entry.id + '" title="Remove"><i class="fas fa-times"></i></button>' +
          '</div>';
        } else {
          html += '<div class="tt-cell" data-day="' + day + '" data-slot="' + slot + '">+</div>';
        }
      });
    });

    grid.innerHTML = html;

    // Click empty cell → add
    grid.querySelectorAll('.tt-cell:not(.has-class)').forEach(function(cell) {
      cell.addEventListener('click', function() {
        openAddModal(cell.dataset.day, cell.dataset.slot);
      });
    });

    // Delete buttons
    grid.querySelectorAll('.delete-tt-btn').forEach(function(btn) {
      btn.addEventListener('click', function(e) {
        e.stopPropagation();
        if (confirm('Remove this class from timetable?')) {
          d.deleteTimetableEntry(btn.dataset.id);
          render();
          u.showToast('Class removed', 'info');
        }
      });
    });
  }

  function render() {
    var groups = d.getGroups();
    var myGroup = d.getMyGroup();

    // Group selector
    var groupSel = document.getElementById('tt-group-selector');
    if (groupSel) {
      groupSel.innerHTML = '<option value="">All Batches</option>' +
        groups.map(function(g) {
          return '<option value="' + g.id + '"' + (g.id === myGroup ? ' selected' : '') + '>' + g.name + '</option>';
        }).join('');
    }

    if (mode === 'view') {
      renderView();
    } else {
      renderGrid();
    }
  }

  function openAddModal(day, slot) {
    var subjects = d.getSubjects();
    var groups = d.getGroups();

    document.getElementById('tt-day-input').value = day || 'Monday';
    document.getElementById('tt-slot-input').value = slot || '09:00';

    var subSelect = document.getElementById('tt-subject-input');
    subSelect.innerHTML = subjects.map(function(s) {
      return '<option value="' + s.id + '">' + s.name + '</option>';
    }).join('');

    var grpSelect = document.getElementById('tt-group-input');
    grpSelect.innerHTML = '<option value="">All Batches</option>' +
      groups.map(function(g) {
        return '<option value="' + g.id + '">' + g.name + '</option>';
      }).join('');

    u.showModal('modal-add-timetable');
  }

  function formatSlot12(slot) {
    if (!slot) return '';
    var h = parseInt(slot.split(':')[0]);
    var ampm = h >= 12 ? 'PM' : 'AM';
    if (h > 12) h -= 12;
    if (h === 0) h = 12;
    return h + ' ' + ampm;
  }

  function init() {
    var addBtn = document.getElementById('tt-add-btn');
    if (addBtn) addBtn.addEventListener('click', function() { openAddModal(); });

    var saveBtn = document.getElementById('tt-save-btn');
    if (saveBtn) saveBtn.addEventListener('click', function() {
      var day = document.getElementById('tt-day-input').value;
      var slot = document.getElementById('tt-slot-input').value;
      var subId = document.getElementById('tt-subject-input').value;
      var grpId = document.getElementById('tt-group-input').value || null;
      if (!subId) { u.showToast('Select a subject', 'error'); return; }
      d.addTimetableEntry(day, slot, subId, grpId);
      u.hideModal();
      render();
      u.showToast('Class added to timetable', 'success');
    });

    var groupSel = document.getElementById('tt-group-selector');
    if (groupSel) groupSel.addEventListener('change', function() {
      d.setMyGroup(groupSel.value);
      render();
    });

    document.querySelectorAll('.tt-mode-btn').forEach(function(btn) {
      btn.addEventListener('click', function() {
        document.querySelectorAll('.tt-mode-btn').forEach(function(b) { b.classList.remove('active'); });
        this.classList.add('active');
        mode = this.getAttribute('data-mode');
        render();
      });
    });
  }

  return { render: render, init: init };
}());

/* ============================================================
   SETTINGS
   ============================================================ */
AttendIQ.settings = (function() {
  var u = AttendIQ.utils;
  var d = AttendIQ.data;

  function render() {
    var profile = d.getProfile();

    // Profile fields
    setValue('settings-name', profile.name || '');
    setValue('settings-college', profile.college || '');
    setValue('settings-semester', profile.semester || '');
    setValue('settings-sem-start', profile.semesterStart || '');
    setValue('settings-sem-end', profile.semesterEnd || '');

    var thresholdInput = document.getElementById('settings-threshold');
    var thresholdDisplay = document.getElementById('threshold-display');
    if (thresholdInput) {
      thresholdInput.value = profile.threshold || 75;
      if (thresholdDisplay) thresholdDisplay.textContent = thresholdInput.value;
    }

    // My group selector
    var groups = d.getGroups();
    var myGroup = d.getMyGroup();
    var myGroupSel = document.getElementById('settings-my-group');
    if (myGroupSel) {
      myGroupSel.innerHTML = '<option value="">None</option>' +
        groups.map(function(g) {
          return '<option value="' + g.id + '"' + (g.id === myGroup ? ' selected' : '') + '>' + g.name + '</option>';
        }).join('');
    }

    // Subjects list
    var subjects = d.getSubjects();
    var subList = document.getElementById('settings-subjects-list');
    if (subList) {
      if (subjects.length === 0) {
        subList.innerHTML = '<div style="color:var(--text-muted);font-size:13px;padding:8px">No subjects. Click + to add.</div>';
      } else {
        subList.innerHTML = subjects.map(function(sub) {
          return '<div class="settings-list-item">' +
            '<span class="list-dot" style="background:' + sub.color + '"></span>' +
            '<span class="list-label">' + sub.name + '</span>' +
            '<span class="list-sub">' + (sub.code || '') + '</span>' +
            '<button class="list-delete" data-id="' + sub.id + '" data-type="subject" title="Delete"><i class="fas fa-trash"></i></button>' +
          '</div>';
        }).join('');
      }
    }

    // Groups list
    var groups = d.getGroups();
    var grpList = document.getElementById('settings-groups-list');
    if (grpList) {
      if (groups.length === 0) {
        grpList.innerHTML = '<div style="color:var(--text-muted);font-size:13px;padding:8px">No groups. Click + to add.</div>';
      } else {
        grpList.innerHTML = groups.map(function(g) {
          return '<div class="settings-list-item">' +
            '<span class="list-dot" style="background:var(--accent)"></span>' +
            '<span class="list-label">' + g.name + '</span>' +
            (g.id === myGroup ? '<span class="list-sub" style="color:var(--safe)">Active</span>' : '') +
            '<button class="list-delete" data-id="' + g.id + '" data-type="group" title="Delete"><i class="fas fa-trash"></i></button>' +
          '</div>';
        }).join('');
      }
    }

    // Holidays list
    var holidays = d.getHolidays();
    var holList = document.getElementById('settings-holidays-list');
    if (holList) {
      if (holidays.length === 0) {
        holList.innerHTML = '<div style="color:var(--text-muted);font-size:13px;padding:8px">No holidays. Click + to add.</div>';
      } else {
        holList.innerHTML = holidays.map(function(h) {
          var dateRange = h.startDate === h.endDate ? h.startDate : h.startDate + ' → ' + h.endDate;
          return '<div class="settings-list-item">' +
            '<span class="list-dot" style="background:var(--holiday)"></span>' +
            '<span class="list-label">' + h.name + '</span>' +
            '<span class="list-sub">' + dateRange + ' (' + h.type + ')</span>' +
            '<button class="list-delete" data-id="' + h.id + '" data-type="holiday" title="Delete"><i class="fas fa-trash"></i></button>' +
          '</div>';
        }).join('');
      }
    }

    // API key
    var apiInput = document.getElementById('settings-api-key');
    if (apiInput) apiInput.value = d.getGeminiKey();

    // Delete handlers
    document.querySelectorAll('.list-delete').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var id = btn.dataset.id;
        var type = btn.dataset.type;
        if (confirm('Delete this ' + type + '?')) {
          if (type === 'subject') d.deleteSubject(id);
          else if (type === 'group') d.deleteGroup(id);
          else if (type === 'holiday') d.deleteHoliday(id);
          render();
          u.showToast(type.charAt(0).toUpperCase() + type.slice(1) + ' deleted', 'info');
        }
      });
    });
  }

  function setValue(id, val) {
    var el = document.getElementById(id);
    if (el) el.value = val;
  }

  function saveSettingsDebounced() {
    var profile = d.getProfile();
    profile.name = document.getElementById('settings-name').value;
    profile.college = document.getElementById('settings-college').value;
    profile.semester = document.getElementById('settings-semester').value;
    profile.semesterStart = document.getElementById('settings-sem-start').value;
    profile.semesterEnd = document.getElementById('settings-sem-end').value;
    profile.threshold = parseInt(document.getElementById('settings-threshold').value) || 75;
    d.saveProfile(profile);

    var myGroupSel = document.getElementById('settings-my-group');
    if (myGroupSel) d.setMyGroup(myGroupSel.value);
  }

  var debouncedSave = AttendIQ.utils.debounce(saveSettingsDebounced, 500);

  function init() {
    // Auto-save profile inputs
    ['settings-name','settings-college','settings-semester','settings-sem-start','settings-sem-end','settings-my-group'].forEach(function(id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener('input', debouncedSave);
      if (el) el.addEventListener('change', debouncedSave);
    });

    var thresholdInput = document.getElementById('settings-threshold');
    if (thresholdInput) thresholdInput.addEventListener('input', function() {
      var display = document.getElementById('threshold-display');
      if (display) display.textContent = thresholdInput.value;
      debouncedSave();
    });

    // API key toggle
    var apiToggle = document.getElementById('api-key-toggle');
    if (apiToggle) apiToggle.addEventListener('click', function() {
      var input = document.getElementById('settings-api-key');
      if (input.type === 'password') { input.type = 'text'; apiToggle.innerHTML = '<i class="fas fa-eye-slash"></i>'; }
      else { input.type = 'password'; apiToggle.innerHTML = '<i class="fas fa-eye"></i>'; }
    });

    // Save API key
    var saveApiBtn = document.getElementById('settings-save-api-btn');
    if (saveApiBtn) saveApiBtn.addEventListener('click', function() {
      d.setGeminiKey(document.getElementById('settings-api-key').value.trim());
      u.showToast('API key saved ✅', 'success');
    });

    // Add Subject
    var addSubBtn = document.getElementById('settings-add-subject-btn');
    var addSubBtn2 = document.getElementById('dash-add-subject-btn');
    function openSubjectModal() {
      document.getElementById('subject-name-input').value = '';
      document.getElementById('subject-code-input').value = '';
      // Reset color picker
      document.querySelectorAll('#subject-color-picker .color-swatch').forEach(function(s, i) {
        s.classList.toggle('selected', i === 0);
      });
      u.showModal('modal-add-subject');
    }
    if (addSubBtn) addSubBtn.addEventListener('click', openSubjectModal);
    if (addSubBtn2) addSubBtn2.addEventListener('click', openSubjectModal);

    // Color picker
    document.querySelectorAll('#subject-color-picker .color-swatch').forEach(function(swatch) {
      swatch.addEventListener('click', function() {
        document.querySelectorAll('#subject-color-picker .color-swatch').forEach(function(s) { s.classList.remove('selected'); });
        swatch.classList.add('selected');
      });
    });

    // Save subject
    var subjectSaveBtn = document.getElementById('subject-save-btn');
    if (subjectSaveBtn) subjectSaveBtn.addEventListener('click', function() {
      var name = document.getElementById('subject-name-input').value.trim();
      if (!name) { u.showToast('Enter subject name', 'error'); return; }
      var code = document.getElementById('subject-code-input').value.trim();
      var color = document.querySelector('#subject-color-picker .color-swatch.selected');
      d.addSubject(name, code, color ? color.dataset.color : '#6366f1');
      u.hideModal();
      render();
      u.showToast('Subject added: ' + name, 'success');
    });

    // Add Group
    var addGrpBtn = document.getElementById('settings-add-group-btn');
    if (addGrpBtn) addGrpBtn.addEventListener('click', function() {
      var name = prompt('Enter group/batch name:');
      if (name && name.trim()) {
        d.addGroup(name.trim());
        render();
        u.showToast('Group added: ' + name.trim(), 'success');
      }
    });

    // Add Holiday
    var addHolBtn = document.getElementById('settings-add-holiday-btn');
    if (addHolBtn) addHolBtn.addEventListener('click', function() {
      document.getElementById('holiday-name-input').value = '';
      document.getElementById('holiday-start-input').value = '';
      document.getElementById('holiday-end-input').value = '';
      u.showModal('modal-add-holiday');
    });
    var holSaveBtn = document.getElementById('holiday-save-btn');
    if (holSaveBtn) holSaveBtn.addEventListener('click', function() {
      var name = document.getElementById('holiday-name-input').value.trim();
      var start = document.getElementById('holiday-start-input').value;
      var end = document.getElementById('holiday-end-input').value || start;
      var type = document.getElementById('holiday-type-input').value;
      if (!name || !start) { u.showToast('Fill in name and start date', 'error'); return; }
      d.addHoliday(name, start, end, type);
      u.hideModal();
      render();
      u.showToast('Holiday added: ' + name, 'success');
    });

    // Export
    var exportBtn = document.getElementById('settings-export-btn');
    if (exportBtn) exportBtn.addEventListener('click', function() {
      var data = d.exportAll();
      var blob = new Blob([data], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = 'attendiq_backup.json'; a.click();
      URL.revokeObjectURL(url);
      u.showToast('Backup exported', 'success');
    });

    // Import
    var importBtn = document.getElementById('settings-import-btn');
    var importFile = document.getElementById('settings-import-file');
    if (importBtn) importBtn.addEventListener('click', function() { importFile.click(); });
    if (importFile) importFile.addEventListener('change', function() {
      var file = importFile.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function(e) {
        if (d.importAll(e.target.result)) {
          u.showToast('Data imported successfully', 'success');
          render();
        } else {
          u.showToast('Invalid backup file', 'error');
        }
      };
      reader.readAsText(file);
    });

    // Reset
    var resetBtn = document.getElementById('settings-reset-btn');
    if (resetBtn) resetBtn.addEventListener('click', function() {
      if (confirm('This will delete ALL your data. Are you sure?')) {
        d.resetAll();
        AttendIQ.demo.load();
        render();
        u.showToast('All data reset', 'warning');
      }
    });

    // PWA Install
    var installBtn = document.getElementById('settings-install-btn');
    if (installBtn) {
      if (AttendIQ._deferredPrompt) {
        installBtn.addEventListener('click', function() {
          AttendIQ._deferredPrompt.prompt();
          AttendIQ._deferredPrompt.userChoice.then(function(choiceResult) {
            if (choiceResult.outcome === 'accepted') u.showToast('App installed! 🎉', 'success');
            AttendIQ._deferredPrompt = null;
          });
        });
      } else {
        installBtn.textContent = 'App already installed or not supported';
        installBtn.disabled = true;
        installBtn.style.opacity = '0.5';
      }
    }

    // Modal close buttons
    document.querySelectorAll('.modal-close, .modal-cancel').forEach(function(btn) {
      btn.addEventListener('click', u.hideModal);
    });
    document.getElementById('modal-overlay').addEventListener('click', function(e) {
      if (e.target === this) u.hideModal();
    });
  }

  return { render: render, init: init };
}());

/* ============================================================
   DEMO DATA
   ============================================================ */
AttendIQ.demo = (function() {
  var d = AttendIQ.data;
  var u = AttendIQ.utils;

  function load() {
    if (d.load(AttendIQ.KEYS.FIRST_RUN) === true) return; // Already loaded

    var profile = {
      name: 'Student',
      college: 'ABC Engineering College',
      semester: '4th Semester',
      semesterStart: '2026-06-01',
      semesterEnd: '2026-11-30',
      threshold: 75
    };
    d.saveProfile(profile);

    var subjects = [
      { id: 's1', name: 'Mathematics', code: 'MA201', color: '#6366f1' },
      { id: 's2', name: 'Physics', code: 'PH202', color: '#06b6d4' },
      { id: 's3', name: 'Data Structures', code: 'CS203', color: '#8b5cf6' },
      { id: 's4', name: 'Electronics', code: 'EC204', color: '#f59e0b' },
      { id: 's5', name: 'English', code: 'HU205', color: '#10b981' }
    ];
    d.save(AttendIQ.KEYS.SUBJECTS, subjects);

    var groups = [
      { id: 'g1', name: 'Batch A' },
      { id: 'g2', name: 'Batch B' }
    ];
    d.save(AttendIQ.KEYS.GROUPS, groups);
    d.setMyGroup('g1');

    var timetable = [
      { id: 't1', day: 'Monday', slot: '09:00', subjectId: 's1', groupId: null },
      { id: 't2', day: 'Monday', slot: '10:00', subjectId: 's2', groupId: null },
      { id: 't3', day: 'Monday', slot: '11:00', subjectId: 's3', groupId: null },
      { id: 't4', day: 'Monday', slot: '14:00', subjectId: 's4', groupId: 'g1' },
      { id: 't5', day: 'Tuesday', slot: '09:00', subjectId: 's3', groupId: null },
      { id: 't6', day: 'Tuesday', slot: '10:00', subjectId: 's5', groupId: null },
      { id: 't7', day: 'Tuesday', slot: '11:00', subjectId: 's1', groupId: null },
      { id: 't8', day: 'Tuesday', slot: '14:00', subjectId: 's2', groupId: 'g1' },
      { id: 't9', day: 'Wednesday', slot: '09:00', subjectId: 's4', groupId: null },
      { id: 't10', day: 'Wednesday', slot: '10:00', subjectId: 's1', groupId: null },
      { id: 't11', day: 'Wednesday', slot: '11:00', subjectId: 's5', groupId: null },
      { id: 't12', day: 'Wednesday', slot: '14:00', subjectId: 's3', groupId: 'g2' },
      { id: 't13', day: 'Thursday', slot: '09:00', subjectId: 's2', groupId: null },
      { id: 't14', day: 'Thursday', slot: '10:00', subjectId: 's3', groupId: null },
      { id: 't15', day: 'Thursday', slot: '11:00', subjectId: 's4', groupId: null },
      { id: 't16', day: 'Thursday', slot: '14:00', subjectId: 's1', groupId: 'g1' },
      { id: 't17', day: 'Friday', slot: '09:00', subjectId: 's5', groupId: null },
      { id: 't18', day: 'Friday', slot: '10:00', subjectId: 's2', groupId: null },
      { id: 't19', day: 'Friday', slot: '11:00', subjectId: 's1', groupId: null },
      { id: 't20', day: 'Friday', slot: '14:00', subjectId: 's4', groupId: 'g2' },
      { id: 't21', day: 'Saturday', slot: '09:00', subjectId: 's3', groupId: null },
      { id: 't22', day: 'Saturday', slot: '10:00', subjectId: 's4', groupId: null }
    ];
    d.save(AttendIQ.KEYS.TIMETABLE, timetable);

    var holidays = [
      { id: 'h1', name: 'Independence Day', startDate: '2026-08-15', endDate: '2026-08-15', type: 'planned' },
      { id: 'h2', name: 'Gandhi Jayanti', startDate: '2026-10-02', endDate: '2026-10-02', type: 'planned' },
      { id: 'h3', name: 'Diwali Break', startDate: '2026-10-19', endDate: '2026-10-23', type: 'planned' },
      { id: 'h4', name: 'Christmas', startDate: '2026-12-25', endDate: '2026-12-25', type: 'planned' }
    ];
    d.save(AttendIQ.KEYS.HOLIDAYS, holidays);

    // Generate attendance data from June 1 to today
    var attendance = [];
    var today = u.formatDate(new Date());
    var currentDate = new Date('2026-06-01T00:00:00');
    var endDate = new Date(today + 'T00:00:00');

    // Subject-specific attendance rates (makes it realistic)
    var rates = { s1: 0.82, s2: 0.75, s3: 0.68, s4: 0.85, s5: 0.90 };

    // Seed random for consistency
    var seed = 12345;
    function seededRandom() {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    }

    while (currentDate <= endDate) {
      var dateStr = u.formatDate(currentDate);
      var dayOfWeek = AttendIQ.DAYS[currentDate.getDay()];

      if (dayOfWeek !== 'Sunday') {
        var isHoliday = holidays.some(function(h) {
          return dateStr >= h.startDate && dateStr <= h.endDate;
        });

        if (!isHoliday) {
          timetable.forEach(function(cls) {
            if (cls.day === dayOfWeek) {
              // Skip if not our group
              if (cls.groupId && cls.groupId !== 'g1') return;

              var rate = rates[cls.subjectId] || 0.8;
              var rand = seededRandom();
              var status;
              if (rand < rate) {
                status = 'present';
              } else if (rand < rate + 0.03) {
                status = 'cancelled';
              } else {
                status = 'absent';
              }

              attendance.push({
                subjectId: cls.subjectId,
                date: dateStr,
                slot: cls.slot,
                status: status
              });
            }
          });
        }
      }
      currentDate.setDate(currentDate.getDate() + 1);
    }
    d.save(AttendIQ.KEYS.ATTENDANCE, attendance);

    // Demo assignments
    var assignments = [
      { id: 'a1', subjectId: 's1', title: 'Linear Algebra Problem Set', dueDate: '2026-07-10', dueTime: '23:59', priority: 'high', status: 'pending', description: 'Complete problems 1-20 from Chapter 5', createdAt: '2026-07-01T10:00:00' },
      { id: 'a2', subjectId: 's3', title: 'Binary Tree Implementation', dueDate: '2026-07-15', dueTime: '17:00', priority: 'medium', status: 'in-progress', description: 'Implement BST with insert, delete, and traversal', createdAt: '2026-06-28T10:00:00' },
      { id: 'a3', subjectId: 's5', title: 'Essay: Technical Writing', dueDate: '2026-07-08', dueTime: '10:00', priority: 'low', status: 'pending', description: '1500 words on importance of documentation', createdAt: '2026-07-01T10:00:00' },
      { id: 'a4', subjectId: 's2', title: 'Physics Lab Report', dueDate: '2026-07-05', dueTime: '23:59', priority: 'high', status: 'pending', description: 'Optics experiment report with observations', createdAt: '2026-06-30T10:00:00' }
    ];
    d.save(AttendIQ.KEYS.ASSIGNMENTS, assignments);

    if (AttendIQ.syllabus) AttendIQ.syllabus.loadDemo();

    d.save(AttendIQ.KEYS.FIRST_RUN, true);
  }

  return { load: load };
}());

/* ============================================================
   INITIALIZATION
   ============================================================ */
(function() {
  // PWA install prompt
  window.addEventListener('beforeinstallprompt', function(e) {
    e.preventDefault();
    AttendIQ._deferredPrompt = e;
  });

  // Register service worker
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(function(err) {
      console.log('SW registration failed:', err);
    });
  }

  // Handle shared data (PWA share target)
  var urlParams = new URLSearchParams(window.location.search);
  var sharedText = urlParams.get('share_text');
  if (sharedText) {
    // Process after app loads
    setTimeout(function() {
      if (AttendIQ.ai && AttendIQ.ai.parseQuickMessage) {
        AttendIQ.ai.parseQuickMessage(sharedText);
      }
      // Clean URL
      window.history.replaceState({}, '', window.location.pathname);
    }, 1000);
  }

  // Wait for DOM
  document.addEventListener('DOMContentLoaded', function() {
    // Load demo data if first run
    AttendIQ.demo.load();

    // Initialize modules
    AttendIQ.router.init();
    AttendIQ.attendance.init();
    AttendIQ.calendar.init();
    AttendIQ.timetable.init();
    AttendIQ.settings.init();

    // Mobile keyboard scroll-into-view fix
    document.querySelectorAll('input, textarea, select').forEach(function(el) {
      el.addEventListener('focus', function() {
        setTimeout(function() { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 300);
      });
    });

    // Initialize AI module (if loaded)
    setTimeout(function() {
      if (AttendIQ.ai && AttendIQ.ai.init) AttendIQ.ai.init();
      if (AttendIQ.assignments && AttendIQ.assignments.init) AttendIQ.assignments.init();
      if (AttendIQ.syllabus && AttendIQ.syllabus.init) AttendIQ.syllabus.init();
    }, 100);
  });
}());

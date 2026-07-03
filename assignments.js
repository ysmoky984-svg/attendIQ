/* ============================================================
   assignments.js — AttendIQ Assignment Tracker
   Kanban board, list view, CRUD, dashboard widget
   ============================================================ */

var AttendIQ = window.AttendIQ || {};

AttendIQ.assignments = (function() {
  var KEYS = AttendIQ.KEYS;
  var currentView = 'board'; // board | list

  function getAll() {
    return (AttendIQ.data && AttendIQ.data.getAssignments()) || [];
  }

  function saveAll(list) {
    if (AttendIQ.data) AttendIQ.data.saveAssignments(list);
  }

  function add(assignment) {
    var list = getAll();
    assignment.id = assignment.id || AttendIQ.data.generateId();
    assignment.status = assignment.status || 'pending';
    assignment.priority = assignment.priority || 'medium';
    assignment.createdAt = assignment.createdAt || new Date().toISOString();
    list.push(assignment);
    saveAll(list);
    return assignment;
  }

  function update(id, data) {
    var list = getAll();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) { Object.assign(list[i], data); break; }
    }
    saveAll(list);
  }

  function remove(id) {
    saveAll(getAll().filter(function(a) { return a.id !== id; }));
  }

  function getUpcoming(n) {
    var now = new Date();
    return getAll()
      .filter(function(a) { return a.status !== 'completed'; })
      .sort(function(a, b) { return (a.dueDate + (a.dueTime||'')).localeCompare(b.dueDate + (b.dueTime||'')); })
      .slice(0, n || 5);
  }

  function getOverdue() {
    var today = AttendIQ.utils.formatDate(new Date());
    return getAll().filter(function(a) {
      return a.status !== 'completed' && a.dueDate < today;
    });
  }

  function isOverdue(a) {
    if (a.status === 'completed') return false;
    var now = new Date();
    var due = new Date(a.dueDate + 'T' + (a.dueTime || '23:59'));
    return due < now;
  }

  /* ---- Render Main View ---- */
  function render() {
    // View toggle
    var toggle = document.getElementById('asgn-view-toggle');
    if (toggle) {
      toggle.querySelectorAll('.toggle-btn').forEach(function(btn) {
        btn.classList.toggle('active', btn.dataset.view === currentView);
      });
    }

    if (currentView === 'board') {
      renderBoard();
      document.getElementById('asgn-board').classList.remove('hidden');
      document.getElementById('asgn-list').classList.add('hidden');
    } else {
      renderList();
      document.getElementById('asgn-board').classList.add('hidden');
      document.getElementById('asgn-list').classList.remove('hidden');
    }
  }

  /* ---- Kanban Board ---- */
  function renderBoard() {
    var container = document.getElementById('asgn-board');
    if (!container) return;
    var all = getAll();
    var statuses = [
      { key: 'pending', label: '📋 Pending', icon: 'fa-clipboard-list' },
      { key: 'in-progress', label: '🔄 In Progress', icon: 'fa-spinner' },
      { key: 'completed', label: '✅ Completed', icon: 'fa-check-circle' }
    ];

    container.innerHTML = statuses.map(function(st) {
      var items = all.filter(function(a) { return a.status === st.key; })
        .sort(function(a, b) { return (a.dueDate||'').localeCompare(b.dueDate||''); });

      var cardsHtml = items.map(function(a) {
        return buildCardHtml(a, st.key);
      }).join('');

      if (items.length === 0) {
        cardsHtml = '<div class="empty-state" style="padding:20px"><p style="font-size:12px">No items</p></div>';
      }

      return '<div class="asgn-column">' +
        '<div class="asgn-col-header">' + st.label + ' <span class="asgn-col-count">' + items.length + '</span></div>' +
        '<div class="asgn-cards">' + cardsHtml + '</div>' +
      '</div>';
    }).join('');

    // Attach event listeners
    attachCardListeners(container);
  }

  function buildCardHtml(a, currentStatus) {
    var sub = AttendIQ.utils.getSubjectById(a.subjectId);
    var subName = sub ? sub.name : 'General';
    var subColor = sub ? sub.color : '#6366f1';
    var overdueClass = isOverdue(a) ? ' overdue' : '';
    var dueStr = AttendIQ.utils.relativeDatetime(a.dueDate, a.dueTime);
    var dueClass = isOverdue(a) ? ' overdue' : '';
    var priorityClass = 'priority-' + a.priority;

    // Movement buttons
    var moveActions = '';
    if (currentStatus === 'pending') {
      moveActions = '<button class="asgn-action-btn move-btn" data-id="' + a.id + '" data-to="in-progress">→ In Progress</button>';
    } else if (currentStatus === 'in-progress') {
      moveActions = '<button class="asgn-action-btn move-btn" data-id="' + a.id + '" data-to="pending">← Pending</button>' +
                    '<button class="asgn-action-btn move-btn" data-id="' + a.id + '" data-to="completed">→ Done</button>';
    } else {
      moveActions = '<button class="asgn-action-btn move-btn" data-id="' + a.id + '" data-to="in-progress">← Reopen</button>';
    }

    return '<div class="asgn-card' + overdueClass + '" style="border-left-color:' + subColor + '" data-id="' + a.id + '">' +
      '<span class="asgn-priority-badge ' + priorityClass + '">' + priorityLabel(a.priority) + '</span>' +
      '<div class="asgn-card-title">' + escHtml(a.title) + '</div>' +
      '<div class="asgn-card-subject"><span class="subj-dot" style="background:' + subColor + '"></span>' + subName + '</div>' +
      '<div class="asgn-card-due' + dueClass + '">' + dueStr + '</div>' +
      '<div class="asgn-card-actions">' + moveActions +
        '<button class="asgn-action-btn delete-btn" data-id="' + a.id + '"><i class="fas fa-trash"></i></button>' +
      '</div>' +
    '</div>';
  }

  /* ---- List View ---- */
  function renderList() {
    var container = document.getElementById('asgn-list');
    if (!container) return;
    var all = getAll().sort(function(a, b) {
      // Sort: incomplete first, then by due date
      if (a.status === 'completed' && b.status !== 'completed') return 1;
      if (a.status !== 'completed' && b.status === 'completed') return -1;
      return (a.dueDate||'').localeCompare(b.dueDate||'');
    });

    if (all.length === 0) {
      container.innerHTML = '<div class="empty-state"><i class="fas fa-tasks"></i><p>No assignments yet. Click + to add one.</p></div>';
      return;
    }

    container.innerHTML = all.map(function(a) {
      var sub = AttendIQ.utils.getSubjectById(a.subjectId);
      var subName = sub ? sub.name : 'General';
      var subColor = sub ? sub.color : '#6366f1';
      var dueStr = AttendIQ.utils.relativeDatetime(a.dueDate, a.dueTime);
      var dueClass = isOverdue(a) ? ' overdue' : '';
      var statusIcon = a.status === 'completed' ? 'fa-check-circle' : (a.status === 'in-progress' ? 'fa-spinner' : 'fa-circle');
      var statusColor = a.status === 'completed' ? 'var(--safe)' : (a.status === 'in-progress' ? 'var(--warning)' : 'var(--text-muted)');

      return '<div class="asgn-list-item" style="border-left-color:' + subColor + (a.status === 'completed' ? ';opacity:0.6' : '') + '">' +
        '<div class="asgn-list-info">' +
          '<div class="asgn-list-title">' + escHtml(a.title) + '</div>' +
          '<div class="asgn-list-sub">' + subName + ' · <span class="' + dueClass + '">' + dueStr + '</span> · <span class="asgn-priority-badge ' + 'priority-' + a.priority + '" style="font-size:9px;padding:1px 5px">' + priorityLabel(a.priority) + '</span></div>' +
        '</div>' +
        '<div class="asgn-list-actions">' +
          '<select class="select-input status-select" data-id="' + a.id + '" style="font-size:11px;padding:4px 8px;width:auto;min-width:100px">' +
            '<option value="pending"' + (a.status === 'pending' ? ' selected' : '') + '>📋 Pending</option>' +
            '<option value="in-progress"' + (a.status === 'in-progress' ? ' selected' : '') + '>🔄 In Progress</option>' +
            '<option value="completed"' + (a.status === 'completed' ? ' selected' : '') + '>✅ Completed</option>' +
          '</select>' +
          '<button class="asgn-action-btn delete-btn" data-id="' + a.id + '"><i class="fas fa-trash"></i></button>' +
        '</div>' +
      '</div>';
    }).join('');

    // Status change listeners
    container.querySelectorAll('.status-select').forEach(function(sel) {
      sel.addEventListener('change', function() {
        update(sel.dataset.id, { status: sel.value });
        render();
        AttendIQ.utils.showToast('Status updated', 'success');
      });
    });

    // Delete listeners
    container.querySelectorAll('.delete-btn').forEach(function(btn) {
      btn.addEventListener('click', function() {
        if (confirm('Delete this assignment?')) {
          remove(btn.dataset.id);
          render();
          AttendIQ.utils.showToast('Assignment deleted', 'info');
        }
      });
    });
  }

  /* ---- Dashboard Widget ---- */
  function renderWidget() {
    var container = document.getElementById('dashboard-assignments');
    if (!container) return;

    var upcoming = getUpcoming(3);
    var overdueCount = getOverdue().length;

    if (upcoming.length === 0) {
      container.innerHTML = '<div style="color:var(--text-muted);font-size:13px;padding:12px">No upcoming assignments 🎉</div>';
      return;
    }

    var html = '';
    if (overdueCount > 0) {
      html += '<div class="dash-asgn-item" style="border-left-color:var(--danger);background:var(--danger-bg)">' +
        '<span class="dash-asgn-name" style="color:var(--danger)">⚠️ ' + overdueCount + ' overdue assignment' + (overdueCount > 1 ? 's' : '') + '</span>' +
      '</div>';
    }

    html += upcoming.map(function(a) {
      var sub = AttendIQ.utils.getSubjectById(a.subjectId);
      var subColor = sub ? sub.color : '#6366f1';
      var dueStr = AttendIQ.utils.relativeDatetime(a.dueDate, a.dueTime);
      var dueClass = isOverdue(a) ? 'overdue' : '';
      return '<div class="dash-asgn-item" style="border-left-color:' + subColor + '">' +
        '<span class="dash-asgn-name">' + escHtml(a.title) + '</span>' +
        '<span class="dash-asgn-due ' + dueClass + '">' + dueStr + '</span>' +
      '</div>';
    }).join('');

    container.innerHTML = html;
  }

  /* ---- Helpers ---- */
  function priorityLabel(p) {
    return p === 'high' ? '🔴 High' : (p === 'medium' ? '🟡 Medium' : '🟢 Low');
  }

  function escHtml(str) {
    var div = document.createElement('div');
    div.textContent = str || '';
    return div.innerHTML;
  }

  function attachCardListeners(container) {
    container.querySelectorAll('.move-btn').forEach(function(btn) {
      btn.addEventListener('click', function(e) {
        e.stopPropagation();
        update(btn.dataset.id, { status: btn.dataset.to });
        render();
        AttendIQ.utils.showToast('Assignment moved', 'success');
      });
    });
    container.querySelectorAll('.delete-btn').forEach(function(btn) {
      btn.addEventListener('click', function(e) {
        e.stopPropagation();
        if (confirm('Delete this assignment?')) {
          remove(btn.dataset.id);
          render();
          AttendIQ.utils.showToast('Assignment deleted', 'info');
        }
      });
    });
  }

  /* ---- Init ---- */
  function init() {
    // View toggle buttons
    var toggle = document.getElementById('asgn-view-toggle');
    if (toggle) {
      toggle.querySelectorAll('.toggle-btn').forEach(function(btn) {
        btn.addEventListener('click', function() {
          currentView = btn.dataset.view;
          render();
        });
      });
    }

    // Add button
    var addBtn = document.getElementById('asgn-add-btn');
    if (addBtn) addBtn.addEventListener('click', function() {
      openAddModal();
    });

    // Save button in modal
    var saveBtn = document.getElementById('asgn-save-btn');
    if (saveBtn) saveBtn.addEventListener('click', function() {
      var title = document.getElementById('asgn-title').value.trim();
      var subId = document.getElementById('asgn-subject').value;
      var dueDate = document.getElementById('asgn-due-date').value;
      var dueTime = document.getElementById('asgn-due-time').value || '23:59';
      var priority = document.getElementById('asgn-priority').value;
      var description = document.getElementById('asgn-description').value;

      if (!title) { AttendIQ.utils.showToast('Enter assignment title', 'error'); return; }
      if (!dueDate) { AttendIQ.utils.showToast('Select due date', 'error'); return; }

      add({
        subjectId: subId,
        title: title,
        dueDate: dueDate,
        dueTime: dueTime,
        priority: priority,
        description: description
      });

      AttendIQ.utils.hideModal();
      render();
      AttendIQ.utils.showToast('Assignment added: ' + title, 'success');
    });
  }

  function openAddModal() {
    // Clear form
    document.getElementById('asgn-title').value = '';
    document.getElementById('asgn-due-date').value = '';
    document.getElementById('asgn-due-time').value = '23:59';
    document.getElementById('asgn-priority').value = 'medium';
    document.getElementById('asgn-description').value = '';

    // Populate subject dropdown
    var subjects = AttendIQ.data.getSubjects();
    var subSelect = document.getElementById('asgn-subject');
    subSelect.innerHTML = '<option value="">General</option>' +
      subjects.map(function(s) {
        return '<option value="' + s.id + '">' + s.name + '</option>';
      }).join('');

    AttendIQ.utils.showModal('modal-add-assignment');
  }

  return {
    getAll: getAll, add: add, update: update, remove: remove,
    getUpcoming: getUpcoming, getOverdue: getOverdue,
    render: render, renderBoard: renderBoard, renderList: renderList,
    renderWidget: renderWidget, init: init
  };
}());

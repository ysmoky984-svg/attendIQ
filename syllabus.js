var AttendIQ = window.AttendIQ || {};

AttendIQ.syllabus = (function() {
  var STORAGE_KEY = 'iq_syllabus';

  function generateId() {
    return '_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
  }

  function getAll() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
    } catch (e) {
      return [];
    }
  }

  function saveAll(data) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  }

  function add(subjectId, unit, name) {
    var list = getAll();
    var topic = {
      id: generateId(),
      subjectId: subjectId,
      unit: unit || 'General',
      name: name,
      status: 'not-started'
    };
    list.push(topic);
    saveAll(list);
    return topic;
  }

  function update(id, data) {
    var list = getAll();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) {
        Object.assign(list[i], data);
        break;
      }
    }
    saveAll(list);
  }

  function remove(id) {
    var list = getAll();
    list = list.filter(function(t) { return t.id !== id; });
    saveAll(list);
  }

  function getBySubject(subjectId) {
    return getAll().filter(function(t) { return t.subjectId === subjectId; });
  }

  function getCompletionBySubject(subjectId) {
    var topics = getBySubject(subjectId);
    var total = topics.length;
    var completed = topics.filter(function(t) { return t.status === 'completed'; }).length;
    var inProgress = topics.filter(function(t) { return t.status === 'in-progress'; }).length;
    var pct = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total: total, completed: completed, inProgress: inProgress, pct: pct };
  }

  function getOverallCompletion() {
    var topics = getAll();
    var total = topics.length;
    var completed = topics.filter(function(t) { return t.status === 'completed'; }).length;
    var pct = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total: total, completed: completed, pct: pct };
  }

  function render() {
    var container = document.getElementById('syllabus-subjects');
    if (!container) return;
    
    var overall = getOverallCompletion();
    document.getElementById('syllabus-overall-bar').style.width = overall.pct + '%';
    document.getElementById('syllabus-overall-pct').textContent = overall.pct + '%';

    var subjects = AttendIQ.data.getSubjects();
    if (subjects.length === 0) {
      container.innerHTML = '<div class="empty-state"><i class="fas fa-book-open"></i><p>Add subjects in Settings to track syllabus.</p></div>';
      return;
    }

    container.innerHTML = '';
    
    subjects.forEach(function(sub) {
      var comp = getCompletionBySubject(sub.id);
      var topics = getBySubject(sub.id);
      
      // Group topics by unit
      var units = {};
      topics.forEach(function(t) {
        if (!units[t.unit]) units[t.unit] = [];
        units[t.unit].push(t);
      });

      var card = document.createElement('div');
      card.className = 'syllabus-subject-card';
      card.style.borderLeftColor = sub.color;
      
      var headerHtml = `
        <div class="syllabus-subject-header" data-id="${sub.id}">
          <div class="syllabus-subject-name">${sub.name}</div>
          <div class="syllabus-subject-progress">
            <div class="syllabus-mini-bar-wrap">
              <div class="syllabus-mini-bar" style="width: ${comp.pct}%; background: ${sub.color}"></div>
            </div>
            <div class="syllabus-mini-pct">${comp.pct}%</div>
            <i class="fas fa-chevron-down syllabus-subject-toggle"></i>
          </div>
        </div>
        <div class="syllabus-topics" id="topics-${sub.id}">
      `;

      var bodyHtml = '';
      Object.keys(units).sort().forEach(function(unitName) {
        bodyHtml += `<div class="syllabus-unit"><div class="syllabus-unit-name">${unitName}</div></div>`;
        units[unitName].forEach(function(t) {
          bodyHtml += `
            <div class="syllabus-topic" data-id="${t.id}">
              <button class="topic-status-btn ${t.status}" title="Toggle status">
                ${t.status === 'completed' ? '<i class="fas fa-check"></i>' : (t.status === 'in-progress' ? '<i class="fas fa-spinner"></i>' : '')}
              </button>
              <div class="topic-name ${t.status === 'completed' ? 'completed' : ''}">${t.name}</div>
              <i class="fas fa-trash topic-delete" title="Delete topic"></i>
            </div>
          `;
        });
      });

      if (topics.length === 0) {
        bodyHtml += `<div style="padding: 16px; text-align: center; color: var(--text-muted); font-size: 12px;">No topics added yet.</div>`;
      }

      bodyHtml += `
          <div class="syllabus-add-topic-btn" data-subject="${sub.id}">
            <i class="fas fa-plus"></i> Add Topic
          </div>
        </div>
      `;
      
      card.innerHTML = headerHtml + bodyHtml;
      container.appendChild(card);
    });

    attachCardListeners(container);
  }

  function attachCardListeners(container) {
    container.querySelectorAll('.syllabus-subject-header').forEach(function(hdr) {
      hdr.addEventListener('click', function() {
        var id = this.getAttribute('data-id');
        var body = document.getElementById('topics-' + id);
        var icon = this.querySelector('.syllabus-subject-toggle');
        if (body.classList.contains('open')) {
          body.classList.remove('open');
          icon.classList.remove('open');
        } else {
          body.classList.add('open');
          icon.classList.add('open');
        }
      });
    });

    container.querySelectorAll('.topic-status-btn').forEach(function(btn) {
      btn.addEventListener('click', function(e) {
        e.stopPropagation();
        var topicEl = this.closest('.syllabus-topic');
        var id = topicEl.getAttribute('data-id');
        var topic = getAll().find(function(t) { return t.id === id; });
        if (topic) {
          var nextStatus = 'not-started';
          if (topic.status === 'not-started') nextStatus = 'in-progress';
          else if (topic.status === 'in-progress') nextStatus = 'completed';
          update(id, { status: nextStatus });
          render();
        }
      });
    });

    container.querySelectorAll('.topic-delete').forEach(function(btn) {
      btn.addEventListener('click', function(e) {
        e.stopPropagation();
        if (confirm('Delete this topic?')) {
          var topicEl = this.closest('.syllabus-topic');
          var id = topicEl.getAttribute('data-id');
          remove(id);
          render();
        }
      });
    });

    container.querySelectorAll('.syllabus-add-topic-btn').forEach(function(btn) {
      btn.addEventListener('click', function(e) {
        e.stopPropagation();
        var subId = this.getAttribute('data-subject');
        openAddModal(subId);
      });
    });
  }

  function openAddModal(subjectId) {
    var select = document.getElementById('topic-subject');
    select.innerHTML = '';
    AttendIQ.data.getSubjects().forEach(function(sub) {
      var opt = document.createElement('option');
      opt.value = sub.id;
      opt.textContent = sub.name;
      if (sub.id === subjectId) opt.selected = true;
      select.appendChild(opt);
    });
    
    document.getElementById('topic-unit').value = '';
    document.getElementById('topic-name').value = '';
    AttendIQ.utils.showModal('modal-add-topic');
  }

  function init() {
    var saveBtn = document.getElementById('topic-save-btn');
    if (saveBtn) {
      saveBtn.addEventListener('click', function() {
        var subjectId = document.getElementById('topic-subject').value;
        var unit = document.getElementById('topic-unit').value.trim();
        var name = document.getElementById('topic-name').value.trim();
        
        if (!name) {
          AttendIQ.utils.showToast('Topic name is required', 'error');
          return;
        }
        
        add(subjectId, unit, name);
        AttendIQ.utils.hideModal('modal-add-topic');
        AttendIQ.utils.showToast('Topic added successfully');
        render();
      });
    }
  }

  function loadDemo() {
    var subjects = AttendIQ.data.getSubjects();
    if (subjects.length === 0 || getAll().length > 0) return;
    
    var demoData = [
      { unit: 'Unit 1: Linear Algebra', name: 'Matrix Operations', status: 'completed' },
      { unit: 'Unit 1: Linear Algebra', name: 'Eigenvalues and Eigenvectors', status: 'in-progress' },
      { unit: 'Unit 2: Calculus', name: 'Multivariable Differentiation', status: 'not-started' },
      { unit: 'Unit 1: Fundamentals', name: 'Data Types and Variables', status: 'completed' },
      { unit: 'Unit 1: Fundamentals', name: 'Control Flow', status: 'completed' },
      { unit: 'Unit 2: OOP', name: 'Classes and Objects', status: 'in-progress' },
      { unit: 'Unit 2: OOP', name: 'Inheritance and Polymorphism', status: 'not-started' }
    ];
    
    var list = [];
    subjects.forEach(function(sub, idx) {
      var numTopics = 3 + (idx % 3); // 3 to 5 topics per subject
      for (var i = 0; i < numTopics; i++) {
        var d = demoData[(idx * 2 + i) % demoData.length];
        list.push({
          id: generateId(),
          subjectId: sub.id,
          unit: d.unit,
          name: d.name + (i > 1 ? ' (' + (i+1) + ')' : ''),
          status: d.status
        });
      }
    });
    saveAll(list);
  }

  return {
    getAll: getAll,
    add: add,
    update: update,
    remove: remove,
    getBySubject: getBySubject,
    getCompletionBySubject: getCompletionBySubject,
    getOverallCompletion: getOverallCompletion,
    render: render,
    init: init,
    loadDemo: loadDemo
  };
}());

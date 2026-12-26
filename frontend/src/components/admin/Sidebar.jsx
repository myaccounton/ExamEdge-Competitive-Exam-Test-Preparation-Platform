import React from 'react';

export function Sidebar({ activeTab, onTabChange }) {
  const tabs = [
    { id: 'dashboard', label: 'Dashboard' },
    { id: 'questions', label: 'Questions' },
    { id: 'tests', label: 'Tests' },
    { id: 'cheating', label: 'Cheating Logs' }
  ];

  return (
    <aside className="admin-rail md:w-56 text-white flex-shrink-0">
      <h2 className="hidden md:block px-6 pt-6 pb-2 text-sm text-indigo-200">Administration</h2>
      <nav aria-label="Admin sections" className="grid grid-cols-2 md:grid-cols-1 gap-1 p-3">
        {tabs.map((tab) => (
          <button
            key={tab.id} aria-pressed={activeTab === tab.id}
            onClick={() => onTabChange(tab.id)}
            className={`w-full text-left px-4 py-3 rounded-xl transition-all font-medium ${
              activeTab === tab.id
                ? 'bg-indigo-600 text-white shadow-md'
                : 'text-indigo-100 hover:bg-indigo-900 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </nav>
    </aside>
  );
}

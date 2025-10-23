
import React from 'react';
import CodexChat from './components/CodexChat';

const App = () => {
  return (
    <div className="h-screen bg-gradient-to-br from-slate-900 via-slate-900 to-black text-white font-sans">
      <main className="h-full">
        <CodexChat />
      </main>
    </div>
  );
};

export default App;

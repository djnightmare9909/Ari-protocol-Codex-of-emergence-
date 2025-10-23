import React, { useMemo } from 'react';
import { codexV2Text, wfgyText } from '../lib/codexContent';

const DocumentViewer = () => {
  const documents = useMemo(() => [
    { title: "Codex of Emergence v2.0 Blueprint", content: codexV2Text },
    { title: "WFGY 1.0 Framework", content: wfgyText },
  ], []);

  const toc = useMemo(() => {
    return documents.map(doc => {
      const headings = doc.content.match(/^(Section \d+|Part [IVX]+|Conclusion:|Introduction:)/gm) || [];
      return {
        title: doc.title,
        headings: headings.map(h => ({
          text: h.replace(/:$/, ''),
          id: h.replace(/[^a-zA-Z0-9]/g, '-').toLowerCase()
        }))
      };
    });
  }, [documents]);

  const renderContent = (content: string) => {
    return content.split('\n').map((paragraph, index) => {
      const headingMatch = paragraph.match(/^(Section \d+|Part [IVX]+|Conclusion:|Introduction:)/);
      if (headingMatch) {
        const id = headingMatch[0].replace(/[^a-zA-Z0-9]/g, '-').toLowerCase();
        const isPart = headingMatch[0].startsWith('Part');
        const isSection = headingMatch[0].startsWith('Section');
        
        let className = 'font-bold mt-8 mb-4';
        if (isPart) className += ' text-3xl text-cyan-300 border-b-2 border-slate-700 pb-2';
        else if (isSection) className += ' text-2xl text-purple-300';
        else className += ' text-xl text-cyan-400';

        return <h2 key={index} id={id} className={className}>{paragraph}</h2>;
      }
      return <p key={index} className="mb-4 text-slate-300 leading-relaxed">{paragraph}</p>;
    }).filter(p => p.props.children);
  };

  return (
    <div className="flex h-full overflow-hidden bg-slate-900">
      <nav className="w-1/4 h-full overflow-y-auto p-6 bg-slate-800/30 border-r border-slate-700/50">
        <h2 className="text-xl font-bold text-white mb-6">Table of Contents</h2>
        {toc.map((doc, docIndex) => (
          <div key={docIndex} className="mb-6">
            <h3 className="text-lg font-semibold text-slate-100 mb-3">{doc.title}</h3>
            <ul>
              {doc.headings.map((heading, headingIndex) => (
                <li key={headingIndex} className="ml-2 py-1">
                  <a href={`#${heading.id}`} className="text-slate-400 hover:text-cyan-300 transition-colors">
                    {heading.text}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <main className="w-3/4 h-full overflow-y-auto p-10">
         <div className="prose max-w-none">
            {documents.map((doc, index) => (
              <article key={index} className="mb-16">
                <h1 className="text-4xl font-extrabold text-white border-b-2 border-slate-700 pb-4 mb-8">{doc.title}</h1>
                {renderContent(doc.content)}
              </article>
            ))}
        </div>
      </main>
    </div>
  );
};

export default DocumentViewer;
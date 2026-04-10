'use client';

import { useState, useEffect } from 'react';
import { supabase } from '../src/utils/supabase'; // Adjust import path as needed
import JSZip from 'jszip'; 

type RepositoryDocument = {
  id: string;
  student_name: string;
  class_group: string;
  term: string;
  session: string;
  file_name: string;
  file_size: string;
  file_url: string; 
  created_at: string;
};

const CLASSES = [
  "Creche", "Nursery 1", "Nursery 2", "Nursery 3",
  "Primary 1", "Primary 2", "Primary 3", "Primary 4", "Primary 5", "Primary 6",
  "JSS 1", "JSS 2", "JSS 3"
];
const TERMS = ["First Term", "Second Term", "Third Term"];
const SESSIONS = ["2023/2024", "2024/2025", "2025/2026", "2026/2027", "2027/2028", "2028/2029"];

export default function DocumentRepository() {
  const [activeTab, setActiveTab] = useState<'repository' | 'upload'>('repository');
  const [documents, setDocuments] = useState<RepositoryDocument[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isZipping, setIsZipping] = useState(false); 
  
  // Advanced Filter State
  const [filterClass, setFilterClass] = useState<string>('All');
  const [filterTerm, setFilterTerm] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>(''); // NEW: Search state
  
  const [formData, setFormData] = useState({ 
    studentName: '', 
    classGroup: CLASSES[4],
    term: TERMS[0], 
    session: SESSIONS[1] 
  });
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  useEffect(() => {
    fetchDocuments();
  }, []);

  const fetchDocuments = async () => {
    setIsLoading(true);
    const { data, error } = await supabase
      .from('documents')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching documents:', error);
    } else {
      setDocuments(data || []);
    }
    setIsLoading(false);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setSelectedFile(e.target.files[0]);
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return alert("Please select a document to upload.");

    setIsUploading(true);

    try {
      const fileExt = selectedFile.name.split('.').pop();
      const filePath = `${Date.now()}_${Math.random().toString(36).substring(7)}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from('result_documents')
        .upload(filePath, selectedFile);

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('result_documents')
        .getPublicUrl(filePath);

      const newDoc = {
        student_name: formData.studentName,
        class_group: formData.classGroup,
        term: formData.term,
        session: formData.session,
        file_name: selectedFile.name,
        file_size: (selectedFile.size / 1024 / 1024).toFixed(2) + ' MB',
        file_url: publicUrl,
      };

      const { error: insertError } = await supabase
        .from('documents')
        .insert([newDoc]);

      if (insertError) throw insertError;

      await fetchDocuments();
      setFormData({ ...formData, studentName: '' }); 
      setSelectedFile(null);
      setActiveTab('repository');
      
    } catch (error: any) {
      alert(`Upload failed: ${error.message}`);
    } finally {
      setIsUploading(false);
    }
  };

  const handleDelete = async (id: string, fileUrl: string) => {
    if(!confirm('Delete this result document permanently?')) return;

    try {
      const { error: dbError } = await supabase
        .from('documents')
        .delete()
        .eq('id', id);
        
      if (dbError) throw dbError;

      setDocuments(documents.filter(d => d.id !== id));

      const filePath = fileUrl.split('/').pop(); 
      if (filePath) {
        await supabase.storage.from('result_documents').remove([filePath]);
      }
      
    } catch (error: any) {
      alert(`Failed to delete: ${error.message}`);
    }
  };

  const handleSingleDownload = async (url: string, filename: string) => {
    try {
      const response = await fetch(url);
      const blob = await response.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(blobUrl);
    } catch (error) {
      alert("Failed to download the file directly. You can still use the View button.");
    }
  };

  const handleBulkDownload = async () => {
    if (filteredDocs.length === 0) return alert("No documents to download.");
    
    setIsZipping(true);
    try {
      const zip = new JSZip();
      const folderName = `Results_${filterClass === 'All' ? 'AllClasses' : filterClass}_${filterTerm === 'All' ? 'AllTerms' : filterTerm}`.replace(/\s+/g, '');
      const folder = zip.folder(folderName);

      if (!folder) throw new Error("Could not create zip folder");

      const fetchPromises = filteredDocs.map(async (doc) => {
        const response = await fetch(doc.file_url);
        const blob = await response.blob();
        const safeStudentName = doc.student_name.replace(/[^a-z0-9]/gi, '_');
        folder.file(`${safeStudentName}_${doc.file_name}`, blob);
      });

      await Promise.all(fetchPromises);

      const zipContent = await zip.generateAsync({ type: "blob" });
      const zipUrl = window.URL.createObjectURL(zipContent);
      
      const link = document.createElement('a');
      link.href = zipUrl;
      link.download = `${folderName}.zip`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(zipUrl);

    } catch (error) {
      console.error(error);
      alert("Failed to bundle files into a ZIP.");
    } finally {
      setIsZipping(false);
    }
  };

  const shareResult = (doc: RepositoryDocument, platform: 'whatsapp' | 'email') => {
    const text = `Christ Park Schools - Academic Result Document\n\nStudent: ${doc.student_name}\nClass: ${doc.class_group}\nTerm: ${doc.term}\nSession: ${doc.session}\n\nView here: ${doc.file_url}`;
    
    if (platform === 'whatsapp') {
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
    } else if (platform === 'email') {
      window.location.href = `mailto:?subject=${encodeURIComponent(doc.student_name + ' Result')}&body=${encodeURIComponent(text)}`;
    }
  };

  // UPDATED: Now filters by Class, Term AND Search Query
  const filteredDocs = documents.filter(doc => {
    const matchClass = filterClass === 'All' || doc.class_group === filterClass;
    const matchTerm = filterTerm === 'All' || doc.term === filterTerm;
    const matchSearch = doc.student_name.toLowerCase().includes(searchQuery.toLowerCase());
    return matchClass && matchTerm && matchSearch;
  });

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-300 font-sans pb-24 flex flex-col items-center">
      
      <header className="w-full max-w-md p-6 flex justify-between items-center border-b border-slate-800 bg-[#060a13]">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-lg flex items-center justify-center overflow-hidden p-1 shadow-md">
            <img src="/logo.png" alt="Christ Park Logo" className="w-full h-full object-contain" />
          </div>
          <div>
            <h1 className="text-white font-bold text-lg leading-tight tracking-wide">Christ Park Schools</h1>
            <p className="text-[#e63946] text-xs font-bold uppercase tracking-widest mt-0.5">Document Portal</p>
          </div>
        </div>
      </header>

      <main className="w-full max-w-md px-4 pt-6 space-y-6">
        
        {activeTab === 'repository' && (
          <div className="space-y-6 animate-in fade-in duration-300">
            
            <div className="bg-[#151E2E] p-4 rounded-xl border border-slate-800 shadow-sm space-y-4">
              
              {/* NEW: Student Search Input */}
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <svg className="w-4 h-4 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path></svg>
                </div>
                <input
                  type="text"
                  placeholder="Search student by name..."
                  className="w-full bg-[#0B1120] border border-slate-700 rounded-lg pl-10 p-2.5 text-white text-sm outline-none focus:border-[#1d3557] transition-colors"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-slate-400 mb-1.5 block tracking-wide uppercase">Class Group</label>
                  <select className="w-full bg-[#0B1120] border border-slate-700 rounded-lg p-2.5 text-white text-sm outline-none focus:border-[#1d3557]" value={filterClass} onChange={e => setFilterClass(e.target.value)}>
                    <option value="All">All Classes</option>
                    {CLASSES.map(cls => (
                      <option key={cls} value={cls}>{cls}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-400 mb-1.5 block tracking-wide uppercase">Academic Term</label>
                  <select className="w-full bg-[#0B1120] border border-slate-700 rounded-lg p-2.5 text-white text-sm outline-none focus:border-[#1d3557]" value={filterTerm} onChange={e => setFilterTerm(e.target.value)}>
                    <option value="All">All Terms</option>
                    {TERMS.map(term => (
                      <option key={term} value={term}>{term}</option>
                    ))}
                  </select>
                </div>
              </div>

              {filteredDocs.length > 0 && (
                <button 
                  onClick={handleBulkDownload} 
                  disabled={isZipping}
                  className={`w-full py-2.5 rounded-lg text-sm font-bold flex justify-center items-center gap-2 border transition-colors ${isZipping ? 'bg-emerald-600/50 border-emerald-500/50 text-white cursor-not-allowed' : 'bg-emerald-600 hover:bg-emerald-500 border-emerald-500 text-white'}`}
                >
                  {isZipping ? (
                     <>
                      <svg className="animate-spin h-4 w-4 text-white" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                      Zipping Files...
                     </>
                  ) : (
                    <>
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"></path></svg>
                      Download All Filtered ({filteredDocs.length})
                    </>
                  )}
                </button>
              )}
            </div>

            {isLoading ? (
              <div className="text-center py-12">
                <div className="w-8 h-8 border-4 border-[#1d3557] border-t-white rounded-full animate-spin mx-auto mb-4"></div>
                <p className="text-slate-500 font-medium">Loading documents...</p>
              </div>
            ) : filteredDocs.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed border-slate-800 rounded-2xl">
                <p className="text-slate-500 font-medium">No results found for this filter.</p>
              </div>
            ) : (
              filteredDocs.map(doc => (
                <div key={doc.id} className="bg-[#151E2E] rounded-2xl p-5 border border-slate-800 shadow-lg">
                  <div className="flex justify-between items-start mb-4">
                    <div className="w-full">
                      <h3 className="text-white font-bold text-lg">{doc.student_name}</h3>
                      <div className="flex flex-wrap gap-2 mt-2">
                        <span className="text-[10px] font-bold bg-[#1d3557]/80 text-blue-300 px-2 py-1 rounded border border-[#1d3557]">{doc.class_group}</span>
                        <span className="text-[10px] font-bold bg-[#e63946]/20 text-red-300 px-2 py-1 rounded border border-[#e63946]/40">{doc.term}</span>
                        <span className="text-[10px] font-bold bg-purple-900/50 text-purple-300 px-2 py-1 rounded border border-purple-800/50">{doc.session}</span>
                      </div>
                      <p className="text-xs text-slate-500 mt-3 truncate">{doc.file_name} • {doc.file_size}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 mt-4 pt-4 border-t border-slate-800">
                     <a href={doc.file_url} target="_blank" rel="noopener noreferrer" className="bg-[#1d3557] hover:bg-[#162944] text-white py-2 rounded-xl text-sm font-medium flex justify-center items-center gap-1.5 border border-[#1d3557] transition-colors shadow-sm">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"></path><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"></path></svg>
                      View
                     </a>

                     <button onClick={() => handleSingleDownload(doc.file_url, `${doc.student_name}_Result.pdf`)} className="bg-slate-700 hover:bg-slate-600 text-white py-2 rounded-xl text-sm font-medium flex justify-center items-center gap-1.5 border border-slate-600 transition-colors shadow-sm">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"></path></svg>
                      Download
                     </button>
                     
                     <button onClick={() => shareResult(doc, 'whatsapp')} className="bg-[#128C7E]/20 hover:bg-[#128C7E]/30 text-[#25D366] py-2 rounded-xl text-xs font-medium flex justify-center items-center gap-1 border border-[#128C7E]/30 transition-colors">
                      WhatsApp
                     </button>
                     
                     <button onClick={() => shareResult(doc, 'email')} className="bg-blue-500/10 hover:bg-blue-500/20 text-blue-400 py-2 rounded-xl text-xs font-medium flex justify-center items-center gap-1 border border-blue-500/20 transition-colors">
                      Email
                     </button>

                     <button onClick={() => handleDelete(doc.id, doc.file_url)} className="col-span-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 py-2.5 rounded-xl text-sm font-medium border border-red-500/20 transition-colors mt-1">
                        Delete Record
                     </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'upload' && (
          <div className="bg-[#151E2E] rounded-2xl p-6 border border-slate-800 shadow-lg animate-in fade-in duration-300">
            <h2 className="text-white font-bold text-lg mb-6 border-b border-slate-800 pb-2">Upload Result</h2>
            
            <form onSubmit={handleUpload} className="space-y-5">
              <div>
                <label className="text-sm text-slate-400 font-medium">Student Name</label>
                <input required type="text" className="w-full bg-[#0B1120] border border-slate-700 rounded-xl p-3 text-white mt-1.5 focus:border-[#1d3557] outline-none" value={formData.studentName} onChange={e => setFormData({...formData, studentName: e.target.value})} />
              </div>
              
              <div>
                <label className="text-sm text-slate-400 font-medium">Class Group</label>
                <select className="w-full bg-[#0B1120] border border-slate-700 rounded-xl p-3 text-white mt-1.5 focus:border-[#1d3557] outline-none" value={formData.classGroup} onChange={e => setFormData({...formData, classGroup: e.target.value})}>
                  {CLASSES.map(cls => (
                    <option key={cls} value={cls}>{cls}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-sm text-slate-400 font-medium">Term</label>
                  <select className="w-full bg-[#0B1120] border border-slate-700 rounded-xl p-3 text-white mt-1.5 focus:border-[#1d3557] outline-none" value={formData.term} onChange={e => setFormData({...formData, term: e.target.value})}>
                    {TERMS.map(term => (
                      <option key={term} value={term}>{term}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-sm text-slate-400 font-medium">Session</label>
                  <select className="w-full bg-[#0B1120] border border-slate-700 rounded-xl p-3 text-white mt-1.5 focus:border-[#1d3557] outline-none" value={formData.session} onChange={e => setFormData({...formData, session: e.target.value})}>
                    {SESSIONS.map(session => (
                      <option key={session} value={session}>{session}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="text-sm text-slate-400 font-medium">Document File (PDF/Image)</label>
                <label className={`mt-1.5 flex flex-col items-center justify-center w-full h-32 border-2 border-dashed rounded-xl cursor-pointer transition-colors ${selectedFile ? 'border-[#e63946] bg-[#e63946]/5' : 'border-slate-700 bg-[#0B1120] hover:border-slate-600'}`}>
                  <div className="flex flex-col items-center justify-center pt-5 pb-6">
                    <svg className={`w-8 h-8 mb-2 ${selectedFile ? 'text-[#e63946]' : 'text-slate-500'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path></svg>
                    <p className="text-sm font-medium text-slate-300 truncate max-w-[200px] px-2 text-center">{selectedFile ? selectedFile.name : 'Tap to browse files'}</p>
                  </div>
                  <input type="file" className="hidden" onChange={handleFileChange} accept=".pdf,.png,.jpg,.jpeg" />
                </label>
              </div>

              <button disabled={isUploading} type="submit" className={`w-full text-white font-bold tracking-wide py-3.5 rounded-xl mt-2 transition-colors shadow-md flex justify-center items-center gap-2 ${isUploading ? 'bg-[#1d3557]/50 cursor-not-allowed' : 'bg-[#1d3557] hover:bg-[#162944]'}`}>
                {isUploading ? (
                  <>
                    <svg className="animate-spin -ml-1 mr-2 h-5 w-5 text-white" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                    Uploading...
                  </>
                ) : 'Save to Repository'}
              </button>
            </form>
          </div>
        )}
      </main>

      <nav className="fixed bottom-0 w-full max-w-md bg-[#0B1120]/95 backdrop-blur-md border-t border-slate-800 flex justify-around p-3 pb-6">
        <button onClick={() => setActiveTab('repository')} className={`flex flex-col items-center gap-1.5 w-1/2 transition-colors ${activeTab === 'repository' ? 'text-white' : 'text-slate-600 hover:text-slate-400'}`}>
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"></path></svg>
          <span className="text-[11px] font-semibold tracking-wide">Documents</span>
        </button>
        <button onClick={() => setActiveTab('upload')} className={`flex flex-col items-center gap-1.5 w-1/2 transition-colors ${activeTab === 'upload' ? 'text-white' : 'text-slate-600 hover:text-slate-400'}`}>
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"></path></svg>
          <span className="text-[11px] font-semibold tracking-wide">Upload</span>
        </button>
      </nav>
    </div>
  );
}
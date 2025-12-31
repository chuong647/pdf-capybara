import React, { useState, useCallback, useRef } from 'react';
import FileUpload from './components/FileUpload';
import DataTable from './components/DataTable';
import Button from './components/Button';
import Spinner from './components/Spinner';
import Login from './components/Login'; // Import Login component
import Signup from './components/Signup'; // Import Signup component
import AdminDashboard from './components/AdminDashboard'; // Import AdminDashboard
import { extractPdfData } from './services/geminiService';
import { downloadCsv } from './services/excelService';
import { ExtractedDocument } from './types';
import { PDFDocument } from 'pdf-lib';
import { uint8ArrayToBase64 } from './services/geminiService';


const MAX_PAGES_PER_CHUNK = 24; // User-defined limit

const App: React.FC = () => {
  const [extractedData, setExtractedData] = useState<ExtractedDocument[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string>('');
  const [uploadedFileSize, setUploadedFileSize] = useState<string>('');
  const [currentChunk, setCurrentChunk] = useState<number>(0);
  const [totalChunks, setTotalChunks] = useState<number>(0);
  const [successfulExtractionsCount, setSuccessfulExtractionsCount] = useState<number>(0);
  const [isDraggingOver, setIsDraggingOver] = useState<boolean>(false); // New state for drag feedback

  // Auth state
  const [currentView, setCurrentView] = useState<'login' | 'signup' | 'app' | 'admin'>(() => {
    // Check localStorage on initial load for persistent login
    if (typeof window !== 'undefined' && localStorage.getItem('isLoggedIn') === 'true') {
      // If logged in, default to 'app' view. Role will be set to 'user' by default for safety.
      // A more robust solution would persist the role in localStorage too.
      return 'app';
    }
    return 'login';
  });

  // New state to track user role for permission-based UI
  const [userRole, setUserRole] = useState<'guest' | 'user' | 'admin' | 'chu_nhiem'>(() => {
    if (typeof window !== 'undefined' && localStorage.getItem('isLoggedIn') === 'true') {
      // Default to 'user' if merely logged in, requiring explicit admin login for admin features.
      // In a real app, this would be loaded from a persisted token/role.
      return 'user';
    }
    return 'guest';
  });

  const fileInputRef = useRef<HTMLInputElement>(null);

  const formatBytes = (bytes: number, decimals = 2) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
  };

  // Moved handleExtractClick declaration before processFileForUpload
  const handleExtractClick = useCallback(async (fileToExtract: File | null = uploadedFile) => {
    if (!fileToExtract) return;

    setLoading(true);
    setError(null);
    setExtractedData([]); // Clear previous data
    setSuccessfulExtractionsCount(0);
    setCurrentChunk(0);
    setTotalChunks(0); // Reset for new upload

    let allExtractedData: ExtractedDocument[] = [];
    const base64Pdfs: string[] = [];

    try {
      const arrayBuffer = await fileToExtract.arrayBuffer();
      const pdfDoc = await PDFDocument.load(arrayBuffer);
      const totalPages = pdfDoc.getPages().length;
      
      // --- Refinement: Explicitly handle empty PDF ---
      if (totalPages === 0) {
        throw new Error("Tài liệu PDF được tải lên có vẻ trống hoặc bị hỏng.");
      }
      // --- End Refinement ---

      if (totalPages > MAX_PAGES_PER_CHUNK) {
        setTotalChunks(Math.ceil(totalPages / MAX_PAGES_PER_CHUNK));
        for (let i = 0; i < totalPages; i += MAX_PAGES_PER_CHUNK) {
          const newPdfDoc = await PDFDocument.create();
          const endPage = Math.min(i + MAX_PAGES_PER_CHUNK, totalPages);
          const pages = await newPdfDoc.copyPages(pdfDoc, Array.from({ length: endPage - i }, (_, k) => i + k));
          pages.forEach((page) => newPdfDoc.addPage(page));

          const pdfBytes = await newPdfDoc.save();
          base64Pdfs.push(uint8ArrayToBase64(pdfBytes));
        }
      } else {
        setTotalChunks(1); // Single chunk
        base64Pdfs.push(uint8ArrayToBase64(await pdfDoc.save()));
      }

      for (let i = 0; i < base64Pdfs.length; i++) {
        setCurrentChunk(i + 1);
        const chunkData = await extractPdfData(base64Pdfs[i]);
        allExtractedData = allExtractedData.concat(chunkData);
      }
      setExtractedData(allExtractedData);
      setSuccessfulExtractionsCount(allExtractedData.length);
    } catch (err: any) {
      console.error("Failed to extract data:", err);
      setError(err.message || "Failed to extract information from PDF. Please try again.");
      setExtractedData([]); // Clear previous data on error
      setSuccessfulExtractionsCount(0);
    } finally {
      setLoading(false);
      setCurrentChunk(0); // Reset chunk progress
      setTotalChunks(0);
    }
  }, [uploadedFile]); // Keep uploadedFile in dependency array if not explicitly passed


  const processFileForUpload = useCallback(async (file: File) => {
    setUploadedFile(file);
    setUploadedFileName(file.name);
    setUploadedFileSize(formatBytes(file.size));
    setError(null);
    setTimeout(() => handleExtractClick(file), 0); // Use setTimeout to allow state to update
  }, [handleExtractClick]); // Add handleExtractClick to dependency array

  const handleFileChange = useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files && event.target.files[0]) {
      await processFileForUpload(event.target.files[0]);
    }
  }, [processFileForUpload]);

  const handleDragOver = useCallback((event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
  }, []);

  const handleDragEnter = useCallback((event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDraggingOver(true);
  }, []);

  const handleDragLeave = useCallback((event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDraggingOver(false);
  }, []);

  const handleDrop = useCallback(async (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDraggingOver(false); // Reset drag state after drop
    if (event.dataTransfer.files && event.dataTransfer.files[0]) {
      await processFileForUpload(event.dataTransfer.files[0]);
    }
  }, [processFileForUpload]);


  const handleDownload = useCallback(() => {
    if (extractedData.length > 0) {
      downloadCsv(extractedData, uploadedFileName || 'extracted_documents');
    }
  }, [extractedData, uploadedFileName]);

  const handleClearResults = useCallback(() => {
    setExtractedData([]);
    setUploadedFile(null);
    setUploadedFileName('');
    setUploadedFileSize('');
    setError(null);
    setSuccessfulExtractionsCount(0);
    if (fileInputRef.current) {
      fileInputRef.current.value = ''; // Clear file input value
    }
  }, []);

  const handleCopyResults = useCallback(() => {
    if (extractedData.length > 0) {
      // Removed headers, only copy rows
      const rows = extractedData.map(doc => {
        let summaryContent = doc.documentSummary;
        if (doc.approvalDetails && doc.approvalDetails.quote) {
          // Append the quote within the summary column, with a newline and quotes for clarity
          summaryContent += `\n"${doc.approvalDetails.quote}"`;
        }
        return [
          doc.documentSymbol,
          doc.documentDate,
          summaryContent,
          doc.author,
        ].join('\t'); // Join columns with a tab character
      });

      const textToCopy = rows.join('\n'); // Join rows with newlines, no header

      navigator.clipboard.writeText(textToCopy)
        .then(() => alert('Đã sao chép kết quả vào clipboard!'))
        .catch((err) => console.error('Failed to copy results:', err));
    }
  }, [extractedData]);

  const handleLoginSuccess = useCallback((view: 'app' | 'admin', role: 'guest' | 'user' | 'admin' | 'chu_nhiem') => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('isLoggedIn', 'true'); // Persistent login for any successful login
    }
    setCurrentView(view);
    setUserRole(role); // Set the user's role
  }, []);

  const handleLogout = useCallback(() => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('isLoggedIn'); // Clear persistent login flag
    }
    setCurrentView('login');
    setUserRole('guest'); // Reset user role on logout
  }, []);

  const loadingMessage = totalChunks > 1
    ? `Extracting information from chunk ${currentChunk} of ${totalChunks}, please wait...`
    : `Extracting information, please wait...`;

  const progressPercentage = totalChunks > 0 ? (currentChunk / totalChunks) * 100 : 0;

  // Render Logic based on currentView
  if (currentView === 'login') {
    return <Login onLoginSuccess={handleLoginSuccess} onNavigateToSignup={() => setCurrentView('signup')} />;
  }

  if (currentView === 'signup') {
    return <Signup onSignupSuccess={(view, role) => handleLoginSuccess(view, role)} onNavigateToLogin={() => setCurrentView('login')} />;
  }

  if (currentView === 'admin') {
    // If an admin/chu_nhiem is logged in, and they are in the admin view,
    // ensure `userRole` reflects that. This is crucial for returning to 'app' view.
    // This assumes if currentView is 'admin', userRole should implicitly be admin/chu_nhiem.
    // If not, it means there's a state inconsistency.
    // For this mock, we trust `handleLoginSuccess` sets `userRole` correctly upon login.
    return <AdminDashboard onLogout={handleLogout} />;
  }

  return (
    <div className="min-h-screen p-4 sm:p-6 lg:p-8">
      <div className="flex justify-between items-center mb-10 mt-6">
        <h1 className="text-5xl font-extrabold tracking-tight text-indigo-800 text-center flex-grow">
          PDF Capybara
        </h1>
        <div className="flex space-x-4"> {/* Container for multiple buttons */}
          {(userRole === 'admin' || userRole === 'chu_nhiem') && currentView === 'app' && (
            <Button onClick={() => setCurrentView('admin')} variant="secondary" className="px-4 py-2 text-sm">
              <svg className="w-4 h-4 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.827 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.827 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924-1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.827-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.827-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"></path><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"></path>
              </svg>
              Admin Dashboard
            </Button>
          )}
          <Button onClick={handleLogout} variant="secondary" className="px-4 py-2 text-sm">
            <svg className="w-4 h-4 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"></path>
            </svg>
            Đăng xuất
          </Button>
        </div>
      </div>

      <div className="max-w-4xl mx-auto space-y-6">
        {/* Mock Login Credentials Display */}
        {/*
        <div className="p-6 bg-blue-50 border border-blue-200 rounded-xl shadow-sm text-center">
          <h3 className="text-xl font-bold text-blue-800 mb-3">Thông tin đăng nhập mẫu (chỉ để thử nghiệm)</h3>
          <p className="text-sm text-red-600 mb-3 font-medium">
            <strong className="text-red-700">Cảnh báo bảo mật:</strong> Ứng dụng này KHÔNG lưu trữ hoặc hiển thị mật khẩu vì lý do an toàn.<br />
            Chỉ tên người dùng mẫu được hiển thị để tham khảo.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-left">
            <div>
              <p className="font-semibold text-gray-800">Trang quản lý (Admin):</p>
              <p className="text-gray-700">Email: <span className="font-mono">admin@example.com</span></p>
              <p className="text-gray-500 text-xs italic">Mật khẩu: `password123` (không hiển thị)</p>
            </div>
            <div>
              <p className="font-semibold text-gray-800">Trang quản lý (Chủ nhiệm):</p>
              <p className="text-gray-700">Email: <span className="font-mono">chuongdang647@gmail.com</span></p>
              <p className="text-gray-500 text-xs italic">Mật khẩu: `707752@#Dtc` (không hiển thị)</p>
            </div>
            <div>
              <p className="font-semibold text-gray-800">Trang người dùng:</p>
              <p className="text-gray-700">Email: <span className="font-mono">nhuy009@gmail.com</span></p>
              <p className="text-gray-500 text-xs italic">Mật khẩu: `707752@#Ny` (không hiển thị)</p>
            </div>
          </div>
        </div>
        */}

        {/* Upload Zone */}
        <div
          className={`p-10 border-2 border-dashed rounded-xl flex flex-col items-center justify-center text-center space-y-4 cursor-pointer transition-colors duration-200
            ${isDraggingOver ? 'bg-blue-50 border-blue-500' : 'bg-yellow-50 border-yellow-300'}
          `}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragEnter={handleDragEnter}
          onDragLeave={handleDragLeave}
          onClick={() => fileInputRef.current?.click()}
        >
          {/* FileUpload component is now only for visual display and triggering file input */}
          <FileUpload
            uploadedFile={uploadedFile}
            uploadedFileName={uploadedFileName}
            uploadedFileSize={uploadedFileSize}
            onFileChange={handleFileChange}
            onDrop={handleDrop} // Keep for FileUpload's own onDrop handling if needed, though parent handles main logic
            onDragOver={handleDragOver} // Keep for FileUpload's own onDragOver handling if needed
            fileInputRef={fileInputRef}
          />
          {uploadedFile && loading && (
            <div className="mt-4 w-full px-4">
              <Spinner />
              <p className="text-indigo-800 text-sm mt-2">{loadingMessage}</p>
              {totalChunks > 0 && (
                <>
                  <p className="text-indigo-700 text-sm font-semibold mt-1">
                    Progress: {progressPercentage.toFixed(0)}%
                  </p>
                  <div className="w-full bg-gray-700 rounded-full h-2.5 mt-2" role="progressbar" aria-valuenow={progressPercentage} aria-valuemin={0} aria-valuemax={100}>
                    <div
                      className="bg-gradient-to-r from-indigo-400 to-indigo-600 shadow-md h-2.5 rounded-full transition-all duration-300 ease-out"
                      style={{ width: `${progressPercentage}%` }}
                    ></div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {error && (
          <div className="p-4 bg-red-100 text-red-700 rounded-xl shadow-sm flex items-center">
            <svg className="h-6 w-6 mr-3 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <div>
              <p className="font-semibold">Error:</p>
              <p>{error}</p>
              <p className="mt-2 text-sm">Please ensure the PDF is clear and contains the expected information. Also, check if your API Key is correctly configured.</p>
            </div>
          </div>
        )}

        {/* Action Buttons & Success Message */}
        {!loading && extractedData.length > 0 && (
          <div className="flex flex-col sm:flex-row justify-between items-center space-y-4 sm:space-y-0 sm:space-x-4 mb-6">
            <div className="flex space-x-4">
              <Button onClick={handleDownload} variant="success">
                <svg className="w-5 h-5 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"></path>
                </svg>
                Xuất Excel
              </Button>
              <Button onClick={handleClearResults} variant="danger">
                <svg className="w-5 h-5 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path>
                </svg>
                Xóa kết quả
              </Button>
            </div>
            {successfulExtractionsCount > 0 && (
              <div className="p-3 bg-green-100 text-green-700 rounded-lg flex items-center shadow-sm">
                <svg className="w-5 h-5 mr-2 text-green-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path>
                </svg>
                <p>Đã trích xuất thành công {successfulExtractionsCount} văn bản.</p>
              </div>
            )}
          </div>
        )}

        {/* Results Section */}
        {!loading && !error && extractedData.length > 0 && (
          <div className="p-8 bg-white rounded-xl shadow-lg">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold text-gray-800">Kết quả</h2>
              <Button onClick={handleCopyResults} variant="secondary">
                <svg className="w-4 h-4 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m-4 3H9m10 0a2 2 0 012 2v3a2 2 0 01-2 2H9a2 2 0 01-2-2v-3a2 2 0 012-2h4"></path>
                </svg>
                Sao chép
              </Button>
            </div>
            <DataTable data={extractedData} />
          </div>
        )}

        {!loading && !error && extractedData.length === 0 && uploadedFileName && successfulExtractionsCount === 0 && (
             <div className="p-4 bg-yellow-50 text-yellow-700 rounded-xl shadow-sm text-center flex items-center justify-center">
               <svg className="h-6 w-6 mr-3 text-yellow-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                 <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
               </svg>
               <p>No relevant data found in "{uploadedFileName}" based on the extraction criteria.</p>
             </div>
        )}

        {!loading && !error && extractedData.length === 0 && !uploadedFile && (
          <div className="p-4 bg-gray-100 text-gray-600 rounded-xl shadow-sm text-center">
            <p>Upload a PDF document to start extracting information.</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default App;
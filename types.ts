export interface ApprovalDetails {
  cadreName: string;
  quote: string;
}

export interface ExtractedDocument {
  documentSymbol: string;
  documentDate: string; // dd/mm/yyyy
  documentSummary: string; // New: General summary for 'Trích yếu nội dung'
  approvalDetails?: ApprovalDetails; // Optional based on specific conditions
  author: string;
}
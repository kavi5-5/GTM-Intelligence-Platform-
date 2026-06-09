export interface Opportunity {
  opportunity_id: string;
  account_name: string;
  deal_value: number;
  stage: string;
  close_date: string;
  last_activity_date: string;
  forecast_category: string;
  risk_score: number;
  summary?: string;
  urgency?: string;
  source?: string;
}

export interface Signal {
  signal_id: string;
  opportunity_id: string;
  signal_type: string;
  description: string;
  severity: 'high' | 'medium' | 'low';
  extracted_at: string;
}

export interface Notification {
  id: string;
  type: 'error' | 'warning' | 'info' | 'success';
  category: string;
  title: string;
  message: string;
  opportunity_id: string;
  deal_value: number;
  priority: 'high' | 'medium' | 'low';
  created_at: string;
}

export interface AnalystResult {
  question: string;
  sql: string;
  results: Record<string, any>[];
  narrative: string;
  row_count: number;
  timestamp: string;
}

export interface DashboardKPIs {
  meetings_captured?: number;
  transcripts_saved?: number;
  intelligence_processed?: number;
  avg_sentiment?: number;
  high_priority_count?: number;
  notifications_total?: number;
  notifications_delivered?: number;
}

export interface LiveTranscript {
  ingest_id: string;
  meeting_id: string;
  title: string;
  organizer_email: string;
  source: string;
  received_at: string;
  char_count: number;
  sentiment?: string;
  sentiment_score?: number;
  summary?: string;
  urgency?: string;
  email_status?: string;
  email_sent_to?: string;
  email_sent_at?: string;
}

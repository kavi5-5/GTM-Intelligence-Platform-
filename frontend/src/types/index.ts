export interface Opportunity {
  opportunity_id: string;
  account_name: string;
  deal_value: number;
  stage: string;
  close_date: string;
  last_activity_date: string;
  forecast_category: string;
  risk_score: number;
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
  total_opportunities: number;
  total_pipeline_value: number;
  avg_risk_score: number;
  high_risk_count: number;
  closed_won_count: number;
  closed_won_value: number;
}

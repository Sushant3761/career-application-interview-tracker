export enum SourceVerificationStatus {
  VERIFIED = 'VERIFIED',
  NEEDS_MANUAL_VERIFICATION = 'NEEDS_MANUAL_VERIFICATION'
}

export interface ApprovedSource {
  id: string;
  name: string;
  source_type: string;
  official_domain: string;
  api_base_url?: string;
  enabled: boolean;
  verification_status: SourceVerificationStatus;
  companies?: string[];
  created_at?: string;
  updated_at?: string;
}

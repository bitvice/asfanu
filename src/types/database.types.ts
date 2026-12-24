export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type UserRole = 'admin' | 'operator' | 'viewer';
export type ImportStatus = 'pending' | 'processing' | 'completed' | 'failed' | 'completed_with_errors';
export type RowImportStatus = 'pending' | 'imported' | 'failed' | 'skipped' | 'duplicate';
export type DuplicateConfidence = 'exact_duplicate' | 'probable_duplicate' | 'possible_duplicate';
export type CampaignStatus = 'draft' | 'active' | 'archived';

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          full_name: string;
          email: string;
          role: UserRole;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          full_name: string;
          email: string;
          role?: UserRole;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          full_name?: string;
          email?: string;
          role?: UserRole;
          created_at?: string;
          updated_at?: string;
        };
      };
      imports: {
        Row: {
          id: string;
          file_name: string;
          file_size: number;
          status: ImportStatus;
          total_rows: number;
          successful_rows: number;
          failed_rows: number;
          duplicate_rows: number;
          mapping_config: Json;
          started_at: string;
          completed_at: string | null;
          imported_by: string;
        };
        Insert: {
          id?: string;
          file_name: string;
          file_size: number;
          status?: ImportStatus;
          total_rows?: number;
          successful_rows?: number;
          failed_rows?: number;
          duplicate_rows?: number;
          mapping_config?: Json;
          started_at?: string;
          completed_at?: string | null;
          imported_by: string;
        };
        Update: {
          id?: string;
          file_name?: string;
          file_size?: number;
          status?: ImportStatus;
          total_rows?: number;
          successful_rows?: number;
          failed_rows?: number;
          duplicate_rows?: number;
          mapping_config?: Json;
          started_at?: string;
          completed_at?: string | null;
          imported_by?: string;
        };
      };
      registrations: {
        Row: {
          id: string;
          source: string;
          source_import_id: string | null;
          source_row_number: number | null;
          registered_at: string;
          parent_first_name: string;
          parent_last_name: string;
          primary_email: string;
          secondary_email: string | null;
          phone: string;
          postal_address: string | null;
          postal_code: string | null;
          has_large_family_certificate: boolean;
          large_family_certificate_number: string | null;
          large_family_certificate_issued_at: string | null;
          county: string;
          city: string;
          comments: string | null;
          privacy_policy_accepted: boolean;
          family_details: string | null;
          notification_email: string | null;
          internal_notes: string | null;
          family_number: number;
          created_at: string;
          updated_at: string;
          created_by: string | null;
          updated_by: string | null;
        };
        Insert: {
          id?: string;
          family_number?: number;
          source?: string;
          source_import_id?: string | null;
          source_row_number?: number | null;
          registered_at?: string;
          parent_first_name: string;
          parent_last_name: string;
          primary_email: string;
          secondary_email?: string | null;
          phone: string;
          postal_address?: string | null;
          postal_code?: string | null;
          has_large_family_certificate?: boolean;
          large_family_certificate_number?: string | null;
          large_family_certificate_issued_at?: string | null;
          county: string;
          city: string;
          comments?: string | null;
          privacy_policy_accepted?: boolean;
          family_details?: string | null;
          notification_email?: string | null;
          internal_notes?: string | null;
          created_at?: string;
          updated_at?: string;
          created_by?: string | null;
          updated_by?: string | null;
        };
        Update: {
          id?: string;
          source?: string;
          source_import_id?: string | null;
          source_row_number?: number | null;
          registered_at?: string;
          parent_first_name?: string;
          parent_last_name?: string;
          primary_email?: string;
          secondary_email?: string | null;
          phone?: string;
          postal_address?: string | null;
          postal_code?: string | null;
          has_large_family_certificate?: boolean;
          large_family_certificate_number?: string | null;
          large_family_certificate_issued_at?: string | null;
          county?: string;
          city?: string;
          comments?: string | null;
          privacy_policy_accepted?: boolean;
          family_details?: string | null;
          notification_email?: string | null;
          internal_notes?: string | null;
          created_at?: string;
          updated_at?: string;
          created_by?: string | null;
          updated_by?: string | null;
        };
      };
      children: {
        Row: {
          id: string;
          registration_id: string;
          first_name: string;
          last_name: string;
          email: string | null;
          cnp: string;
          age: number | null;
          birth_date: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          registration_id: string;
          first_name: string;
          last_name: string;
          email?: string | null;
          cnp: string;
          age?: number | null;
          birth_date?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          registration_id?: string;
          first_name?: string;
          last_name?: string;
          email?: string | null;
          cnp?: string;
          age?: number | null;
          birth_date?: string | null;
          created_at?: string;
          updated_at?: string;
        };
      };
      import_rows: {
        Row: {
          id: string;
          import_id: string;
          row_number: number;
          status: RowImportStatus;
          raw_data: Json;
          normalized_data: Json | null;
          validation_errors: Json | null;
          duplicate_match_id: string | null;
          duplicate_confidence: DuplicateConfidence | null;
          registration_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          import_id: string;
          row_number: number;
          status?: RowImportStatus;
          raw_data: Json;
          normalized_data?: Json | null;
          validation_errors?: Json | null;
          duplicate_match_id?: string | null;
          duplicate_confidence?: DuplicateConfidence | null;
          registration_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          import_id?: string;
          row_number?: number;
          status?: RowImportStatus;
          raw_data?: Json;
          normalized_data?: Json | null;
          validation_errors?: Json | null;
          duplicate_match_id?: string | null;
          duplicate_confidence?: DuplicateConfidence | null;
          registration_id?: string | null;
          created_at?: string;
        };
      };
      audit_logs: {
        Row: {
          id: string;
          user_id: string | null;
          action: string;
          entity_type: string;
          entity_id: string | null;
          metadata: Json;
          ip_address: string | null;
          user_agent: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string | null;
          action: string;
          entity_type: string;
          entity_id?: string | null;
          metadata?: Json;
          ip_address?: string | null;
          user_agent?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string | null;
          action?: string;
          entity_type?: string;
          entity_id?: string | null;
          metadata?: Json;
          ip_address?: string | null;
          user_agent?: string | null;
          created_at?: string;
        };
      };
      campaigns: {
        Row: {
          id: string;
          name: string;
          slug: string;
          discount_percentage: number;
          description: string | null;
          status: CampaignStatus;
          card_template_config: Json;
          card_background_url: string | null;
          start_date: string | null;
          end_date: string | null;
          campaign_number: number;
          code_slug: string;
          created_at: string;
          updated_at: string;
          created_by: string | null;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          campaign_number?: number;
          code_slug?: string;
          discount_percentage: number;
          description?: string | null;
          status?: CampaignStatus;
          card_template_config?: Json;
          card_background_url?: string | null;
          start_date?: string | null;
          end_date?: string | null;
          created_at?: string;
          updated_at?: string;
          created_by?: string | null;
        };
        Update: {
          id?: string;
          name?: string;
          slug?: string;
          discount_percentage?: number;
          description?: string | null;
          status?: CampaignStatus;
          card_template_config?: Json;
          card_background_url?: string | null;
          start_date?: string | null;
          end_date?: string | null;
          created_at?: string;
          updated_at?: string;
          created_by?: string | null;
        };
      };
      campaign_subscriptions: {
        Row: {
          id: string;
          campaign_id: string;
          registration_id: string;
          coupon_number: number;
          coupon_code: string;
          subscribed_at: string;
          subscribed_by: string | null;
          email_sent_at: string | null;
          email_sent_to: string | null;
        };
        Insert: {
          id?: string;
          campaign_id: string;
          registration_id: string;
          coupon_number?: number;
          coupon_code?: string;
          subscribed_at?: string;
          subscribed_by?: string | null;
          email_sent_at?: string | null;
          email_sent_to?: string | null;
        };
        Update: {
          id?: string;
          campaign_id?: string;
          registration_id?: string;
          coupon_number?: number;
          coupon_code?: string;
          subscribed_at?: string;
          subscribed_by?: string | null;
          email_sent_at?: string | null;
          email_sent_to?: string | null;
        };
      };
      email_campaigns: {
        Row: {
          id: string;
          name: string;
          subject: string;
          body: string;
          body_format: 'text' | 'html';
          status: 'draft' | 'sending' | 'paused' | 'sent' | 'failed';
          last_dispatched_at: string | null;
          consent_confirmed_at: string;
          created_by: string | null;
          created_at: string;
          updated_at: string;
          sent_at: string | null;
        };
        Insert: {
          id?: string;
          name: string;
          subject: string;
          body: string;
          body_format?: 'text' | 'html';
          status?: 'draft' | 'sending' | 'paused' | 'sent' | 'failed';
          last_dispatched_at?: string | null;
          consent_confirmed_at: string;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
          sent_at?: string | null;
        };
        Update: {
          id?: string;
          name?: string;
          subject?: string;
          body?: string;
          body_format?: 'text' | 'html';
          status?: 'draft' | 'sending' | 'paused' | 'sent' | 'failed';
          last_dispatched_at?: string | null;
          consent_confirmed_at?: string;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
          sent_at?: string | null;
        };
      };
      email_campaign_recipients: {
        Row: {
          id: string;
          campaign_id: string;
          email: string;
          name: string | null;
          status: 'pending' | 'sending' | 'sent' | 'failed';
          error: string | null;
          smtp_message_id: string | null;
          sent_at: string | null;
          updated_at: string;
        };
        Insert: {
          id?: string;
          campaign_id: string;
          email: string;
          name?: string | null;
          status?: 'pending' | 'sending' | 'sent' | 'failed';
          error?: string | null;
          smtp_message_id?: string | null;
          sent_at?: string | null;
          updated_at?: string;
        };
        Update: {
          id?: string;
          campaign_id?: string;
          email?: string;
          name?: string | null;
          status?: 'pending' | 'sending' | 'sent' | 'failed';
          error?: string | null;
          smtp_message_id?: string | null;
          sent_at?: string | null;
          updated_at?: string;
        };
      };
    };
    Functions: {
      create_email_campaign_with_recipients: {
        Args: {
          p_name: string;
          p_subject: string;
          p_body: string;
          p_recipients: Json;
          p_body_format?: 'text' | 'html';
        };
        Returns: string;
      };
      get_email_campaign_stats: {
        Args: Record<string, never>;
        Returns: Array<{
          campaign_id: string;
          total: number;
          sent: number;
          failed: number;
          pending: number;
        }>;
      };
      update_email_campaign_recipients: {
        Args: {
          p_campaign_id: string;
          p_recipients: Json;
          p_expected_updated_at: string;
          p_consent_confirmed: boolean;
        };
        Returns: Database['public']['Tables']['email_campaign_recipients']['Row'][];
      };
      start_email_campaign: {
        Args: { p_campaign_id: string; p_retry_failed?: boolean };
        Returns: undefined;
      };
      pause_email_campaign: {
        Args: { p_campaign_id: string };
        Returns: undefined;
      };
      claim_email_campaign_delivery: {
        Args: Record<string, never>;
        Returns: Json;
      };
      finish_email_campaign_delivery: {
        Args: { p_claim_token: string; p_error?: string | null; p_message_id?: string | null };
        Returns: undefined;
      };
    };
  };
}

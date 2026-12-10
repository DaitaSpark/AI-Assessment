export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      assessments: {
        Row: {
          approval_status: Database["public"]["Enums"]["assessment_approval"]
          closed_at: string | null
          created_at: string
          id: string
          instrument_version: string | null
          launched_at: string | null
          organization_id: string
          proposed_end: string | null
          proposed_start: string | null
          reminder_days: number[]
          reminder_days_before_close: number
          review_notes: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          rule_check: Json | null
          status: Database["public"]["Enums"]["assessment_status"]
          submitted_at: string | null
          submitted_by: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approval_status?: Database["public"]["Enums"]["assessment_approval"]
          closed_at?: string | null
          created_at?: string
          id?: string
          instrument_version?: string | null
          launched_at?: string | null
          organization_id: string
          proposed_end?: string | null
          proposed_start?: string | null
          reminder_days?: number[]
          reminder_days_before_close?: number
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          rule_check?: Json | null
          status?: Database["public"]["Enums"]["assessment_status"]
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
        }
        Update: {
          approval_status?: Database["public"]["Enums"]["assessment_approval"]
          closed_at?: string | null
          created_at?: string
          id?: string
          instrument_version?: string | null
          launched_at?: string | null
          organization_id?: string
          proposed_end?: string | null
          proposed_start?: string | null
          reminder_days?: number[]
          reminder_days_before_close?: number
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          rule_check?: Json | null
          status?: Database["public"]["Enums"]["assessment_status"]
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "assessments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      association_aggregates: {
        Row: {
          association_id: string
          computed_at: string
          content: NonNullable<Json>
          id: string
          methodology_version: string
          min_org_group_size: number
          org_count: number
          respondent_count: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          association_id: string
          computed_at?: string
          content: NonNullable<Json>
          id?: string
          methodology_version: string
          min_org_group_size: number
          org_count: number
          respondent_count: number
          updated_at?: string
        }
        Update: {
          association_id?: string
          computed_at?: string
          content?: NonNullable<Json>
          id?: string
          methodology_version?: string
          min_org_group_size?: number
          org_count?: number
          respondent_count?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "association_aggregates_association_id_fkey"
            columns: ["association_id"]
            isOneToOne: true
            referencedRelation: "associations"
            referencedColumns: ["id"]
          },
        ]
      }
      association_member_imports: {
        Row: {
          association_id: string
          column_mapping: Json | null
          completed_at: string | null
          created_at: string
          error: string | null
          file_name: string
          headers: string[]
          id: string
          row_count: number
          skipped_count: number
          status: Database["public"]["Enums"]["member_import_status"]
          storage_path: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          association_id: string
          column_mapping?: Json | null
          completed_at?: string | null
          created_at?: string
          error?: string | null
          file_name: string
          headers?: string[]
          id?: string
          row_count?: number
          skipped_count?: number
          status?: Database["public"]["Enums"]["member_import_status"]
          storage_path: string
          uploaded_by?: string | null
        }
        Update: {
          association_id?: string
          column_mapping?: Json | null
          completed_at?: string | null
          created_at?: string
          error?: string | null
          file_name?: string
          headers?: string[]
          id?: string
          row_count?: number
          skipped_count?: number
          status?: Database["public"]["Enums"]["member_import_status"]
          storage_path?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "association_member_imports_association_id_fkey"
            columns: ["association_id"]
            isOneToOne: false
            referencedRelation: "associations"
            referencedColumns: ["id"]
          },
        ]
      }
      association_members: {
        Row: {
          association_id: string
          contact_email: string | null
          contact_name: string | null
          created_at: string
          email_domain: string | null
          id: string
          import_id: string
          member_id: string | null
          normalized_name: string
          org_name: string
          raw: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          association_id: string
          contact_email?: string | null
          contact_name?: string | null
          created_at?: string
          email_domain?: string | null
          id?: string
          import_id: string
          member_id?: string | null
          normalized_name: string
          org_name: string
          raw?: NonNullable<Json>
        }
        Update: {
          association_id?: string
          contact_email?: string | null
          contact_name?: string | null
          created_at?: string
          email_domain?: string | null
          id?: string
          import_id?: string
          member_id?: string | null
          normalized_name?: string
          org_name?: string
          raw?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "association_members_association_id_fkey"
            columns: ["association_id"]
            isOneToOne: false
            referencedRelation: "associations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "association_members_import_id_fkey"
            columns: ["import_id"]
            isOneToOne: false
            referencedRelation: "association_member_imports"
            referencedColumns: ["id"]
          },
        ]
      }
      associations: {
        Row: {
          branding: NonNullable<Json>
          created_at: string
          id: string
          is_active: boolean
          name: string
          settings: NonNullable<Json>
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branding?: NonNullable<Json>
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          settings?: NonNullable<Json>
          slug: string
          updated_at?: string
        }
        Update: {
          branding?: NonNullable<Json>
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          settings?: NonNullable<Json>
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      audit_log: {
        Row: {
          action: string
          actor_role: string | null
          actor_user_id: string | null
          after: Json | null
          association_id: string | null
          at: string
          before: Json | null
          entity: string
          entity_id: string | null
          id: number
          organization_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_role?: string | null
          actor_user_id?: string | null
          after?: Json | null
          association_id?: string | null
          at?: string
          before?: Json | null
          entity: string
          entity_id?: string | null
          id?: never
          organization_id?: string | null
        }
        Update: {
          action?: string
          actor_role?: string | null
          actor_user_id?: string | null
          after?: Json | null
          association_id?: string | null
          at?: string
          before?: Json | null
          entity?: string
          entity_id?: string | null
          id?: never
          organization_id?: string | null
        }
        Relationships: []
      }
      email_outbox: {
        Row: {
          association_id: string | null
          created_at: string
          created_by: string | null
          html: string
          id: string
          organization_id: string | null
          provider_id: string | null
          sent_at: string | null
          status: Database["public"]["Enums"]["email_status"]
          status_reason: string | null
          subject: string
          template: string
          text_body: string | null
          to_email: string
        }
        ComputedFields: never
        Insert: {
          association_id?: string | null
          created_at?: string
          created_by?: string | null
          html: string
          id?: string
          organization_id?: string | null
          provider_id?: string | null
          sent_at?: string | null
          status?: Database["public"]["Enums"]["email_status"]
          status_reason?: string | null
          subject: string
          template: string
          text_body?: string | null
          to_email: string
        }
        Update: {
          association_id?: string | null
          created_at?: string
          created_by?: string | null
          html?: string
          id?: string
          organization_id?: string | null
          provider_id?: string | null
          sent_at?: string | null
          status?: Database["public"]["Enums"]["email_status"]
          status_reason?: string | null
          subject?: string
          template?: string
          text_body?: string | null
          to_email?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_outbox_association_id_fkey"
            columns: ["association_id"]
            isOneToOne: false
            referencedRelation: "associations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_outbox_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      memberships: {
        Row: {
          association_id: string | null
          created_at: string
          created_by: string | null
          id: string
          organization_id: string | null
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          association_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id?: string | null
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          association_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "memberships_association_id_fkey"
            columns: ["association_id"]
            isOneToOne: false
            referencedRelation: "associations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "memberships_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          activated_at: string | null
          amount_due_cents: number
          association_id: string
          created_at: string
          currency: string
          enrollment_seq: number
          id: string
          invoice_number: string | null
          member_ref: string | null
          name: string
          normalized_name: string | null
          payment_method: Database["public"]["Enums"]["payment_method"] | null
          payment_notes: string | null
          payment_status: Database["public"]["Enums"]["payment_status"]
          point_person_email: string | null
          point_person_name: string | null
          point_person_title: string | null
          primary_email_domain: string | null
          signup_id: string | null
          status: Database["public"]["Enums"]["org_status"]
          stripe_checkout_session_id: string | null
          stripe_customer_id: string | null
          stripe_invoice_id: string | null
          tier_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          amount_due_cents?: number
          association_id: string
          created_at?: string
          currency?: string
          enrollment_seq?: number
          id?: string
          invoice_number?: string | null
          member_ref?: string | null
          name: string
          normalized_name?: string | null
          payment_method?: Database["public"]["Enums"]["payment_method"] | null
          payment_notes?: string | null
          payment_status?: Database["public"]["Enums"]["payment_status"]
          point_person_email?: string | null
          point_person_name?: string | null
          point_person_title?: string | null
          primary_email_domain?: string | null
          signup_id?: string | null
          status?: Database["public"]["Enums"]["org_status"]
          stripe_checkout_session_id?: string | null
          stripe_customer_id?: string | null
          stripe_invoice_id?: string | null
          tier_id?: string | null
          updated_at?: string
        }
        Update: {
          activated_at?: string | null
          amount_due_cents?: number
          association_id?: string
          created_at?: string
          currency?: string
          enrollment_seq?: number
          id?: string
          invoice_number?: string | null
          member_ref?: string | null
          name?: string
          normalized_name?: string | null
          payment_method?: Database["public"]["Enums"]["payment_method"] | null
          payment_notes?: string | null
          payment_status?: Database["public"]["Enums"]["payment_status"]
          point_person_email?: string | null
          point_person_name?: string | null
          point_person_title?: string | null
          primary_email_domain?: string | null
          signup_id?: string | null
          status?: Database["public"]["Enums"]["org_status"]
          stripe_checkout_session_id?: string | null
          stripe_customer_id?: string | null
          stripe_invoice_id?: string | null
          tier_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organizations_association_id_fkey"
            columns: ["association_id"]
            isOneToOne: false
            referencedRelation: "associations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organizations_signup_fk"
            columns: ["signup_id"]
            isOneToOne: false
            referencedRelation: "signups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organizations_tier_id_fkey"
            columns: ["tier_id"]
            isOneToOne: false
            referencedRelation: "pricing_tiers"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_events: {
        Row: {
          amount_cents: number | null
          currency: string | null
          event_id: string
          event_type: string
          id: string
          organization_id: string | null
          payload: NonNullable<Json>
          provider: string
          received_at: string
          result: string | null
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number | null
          currency?: string | null
          event_id: string
          event_type: string
          id?: string
          organization_id?: string | null
          payload: NonNullable<Json>
          provider?: string
          received_at?: string
          result?: string | null
        }
        Update: {
          amount_cents?: number | null
          currency?: string | null
          event_id?: string
          event_type?: string
          id?: string
          organization_id?: string | null
          payload?: NonNullable<Json>
          provider?: string
          received_at?: string
          result?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payment_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      people: {
        Row: {
          can_view_report: boolean
          created_at: string
          created_by: string | null
          email: string
          full_name: string
          id: string
          is_field: boolean
          is_participant: boolean
          location: string
          organization_id: string
          role_level: Database["public"]["Enums"]["role_level"]
          status: Database["public"]["Enums"]["person_status"]
          title: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          can_view_report?: boolean
          created_at?: string
          created_by?: string | null
          email: string
          full_name: string
          id?: string
          is_field: boolean
          is_participant?: boolean
          location?: string
          organization_id: string
          role_level: Database["public"]["Enums"]["role_level"]
          status?: Database["public"]["Enums"]["person_status"]
          title: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          can_view_report?: boolean
          created_at?: string
          created_by?: string | null
          email?: string
          full_name?: string
          id?: string
          is_field?: boolean
          is_participant?: boolean
          location?: string
          organization_id?: string
          role_level?: Database["public"]["Enums"]["role_level"]
          status?: Database["public"]["Enums"]["person_status"]
          title?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "people_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      pricing_tiers: {
        Row: {
          association_id: string
          created_at: string
          currency: string
          id: string
          label: string
          max_orgs: number | null
          price_cents: number
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          association_id: string
          created_at?: string
          currency?: string
          id?: string
          label: string
          max_orgs?: number | null
          price_cents: number
          sort_order: number
          updated_at?: string
        }
        Update: {
          association_id?: string
          created_at?: string
          currency?: string
          id?: string
          label?: string
          max_orgs?: number | null
          price_cents?: number
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pricing_tiers_association_id_fkey"
            columns: ["association_id"]
            isOneToOne: false
            referencedRelation: "associations"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          email: string
          full_name: string | null
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          full_name?: string | null
          id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string
          full_name?: string | null
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      reports: {
        Row: {
          assessment_id: string
          content: NonNullable<Json>
          created_at: string
          executive_summary: string
          generated_at: string
          id: string
          methodology_version: string
          organization_id: string
          recommendations: string
          released_at: string | null
          released_by: string | null
          show_comments: boolean
          status: Database["public"]["Enums"]["report_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assessment_id: string
          content: NonNullable<Json>
          created_at?: string
          executive_summary?: string
          generated_at?: string
          id?: string
          methodology_version: string
          organization_id: string
          recommendations?: string
          released_at?: string | null
          released_by?: string | null
          show_comments?: boolean
          status?: Database["public"]["Enums"]["report_status"]
          updated_at?: string
        }
        Update: {
          assessment_id?: string
          content?: NonNullable<Json>
          created_at?: string
          executive_summary?: string
          generated_at?: string
          id?: string
          methodology_version?: string
          organization_id?: string
          recommendations?: string
          released_at?: string | null
          released_by?: string | null
          show_comments?: boolean
          status?: Database["public"]["Enums"]["report_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reports_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: true
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      signups: {
        Row: {
          association_id: string
          created_at: string
          duplicate_of_org_id: string | null
          email_domain: string | null
          id: string
          ip_hash: string | null
          match_candidates: NonNullable<Json>
          match_reason: string | null
          match_score: number | null
          match_status: Database["public"]["Enums"]["signup_match_status"]
          matched_member_id: string | null
          member_id_input: string | null
          member_ref: string | null
          normalized_name: string
          org_name: string
          organization_id: string | null
          point_person_email: string
          point_person_is_submitter: boolean
          point_person_name: string
          point_person_title: string | null
          rejection_reason: string | null
          review_notes: string | null
          review_status: Database["public"]["Enums"]["signup_review_status"]
          reviewed_at: string | null
          reviewed_by: string | null
          source: string
          submitter_email: string
          submitter_name: string
          submitter_title: string | null
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          association_id: string
          created_at?: string
          duplicate_of_org_id?: string | null
          email_domain?: string | null
          id?: string
          ip_hash?: string | null
          match_candidates?: NonNullable<Json>
          match_reason?: string | null
          match_score?: number | null
          match_status: Database["public"]["Enums"]["signup_match_status"]
          matched_member_id?: string | null
          member_id_input?: string | null
          member_ref?: string | null
          normalized_name: string
          org_name: string
          organization_id?: string | null
          point_person_email: string
          point_person_is_submitter?: boolean
          point_person_name: string
          point_person_title?: string | null
          rejection_reason?: string | null
          review_notes?: string | null
          review_status?: Database["public"]["Enums"]["signup_review_status"]
          reviewed_at?: string | null
          reviewed_by?: string | null
          source?: string
          submitter_email: string
          submitter_name: string
          submitter_title?: string | null
          user_agent?: string | null
        }
        Update: {
          association_id?: string
          created_at?: string
          duplicate_of_org_id?: string | null
          email_domain?: string | null
          id?: string
          ip_hash?: string | null
          match_candidates?: NonNullable<Json>
          match_reason?: string | null
          match_score?: number | null
          match_status?: Database["public"]["Enums"]["signup_match_status"]
          matched_member_id?: string | null
          member_id_input?: string | null
          member_ref?: string | null
          normalized_name?: string
          org_name?: string
          organization_id?: string | null
          point_person_email?: string
          point_person_is_submitter?: boolean
          point_person_name?: string
          point_person_title?: string | null
          rejection_reason?: string | null
          review_notes?: string | null
          review_status?: Database["public"]["Enums"]["signup_review_status"]
          reviewed_at?: string | null
          reviewed_by?: string | null
          source?: string
          submitter_email?: string
          submitter_name?: string
          submitter_title?: string | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "signups_association_id_fkey"
            columns: ["association_id"]
            isOneToOne: false
            referencedRelation: "associations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "signups_duplicate_of_org_id_fkey"
            columns: ["duplicate_of_org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "signups_matched_member_id_fkey"
            columns: ["matched_member_id"]
            isOneToOne: false
            referencedRelation: "association_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "signups_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      survey_invitations: {
        Row: {
          assessment_id: string
          completed_at: string | null
          created_at: string
          expires_at: string
          id: string
          last_reminded_at: string | null
          opened_at: string | null
          organization_id: string
          person_id: string | null
          reminder_count: number
          sent_at: string | null
          started_at: string | null
          status: Database["public"]["Enums"]["invitation_status"]
          token: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assessment_id: string
          completed_at?: string | null
          created_at?: string
          expires_at: string
          id?: string
          last_reminded_at?: string | null
          opened_at?: string | null
          organization_id: string
          person_id?: string | null
          reminder_count?: number
          sent_at?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["invitation_status"]
          token: string
          updated_at?: string
        }
        Update: {
          assessment_id?: string
          completed_at?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          last_reminded_at?: string | null
          opened_at?: string | null
          organization_id?: string
          person_id?: string | null
          reminder_count?: number
          sent_at?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["invitation_status"]
          token?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "survey_invitations_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "survey_invitations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "survey_invitations_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      survey_responses: {
        Row: {
          answers: NonNullable<Json>
          assessment_id: string
          completed_at: string | null
          id: string
          instrument_version: string
          is_field: boolean | null
          location: string | null
          organization_id: string
          respondent_key: string
          role_level: Database["public"]["Enums"]["role_level"] | null
          started_at: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          answers?: NonNullable<Json>
          assessment_id: string
          completed_at?: string | null
          id?: string
          instrument_version: string
          is_field?: boolean | null
          location?: string | null
          organization_id: string
          respondent_key: string
          role_level?: Database["public"]["Enums"]["role_level"] | null
          started_at?: string
          updated_at?: string
        }
        Update: {
          answers?: NonNullable<Json>
          assessment_id?: string
          completed_at?: string | null
          id?: string
          instrument_version?: string
          is_field?: boolean | null
          location?: string | null
          organization_id?: string
          respondent_key?: string
          role_level?: Database["public"]["Enums"]["role_level"] | null
          started_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "survey_responses_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "survey_responses_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      apply_provider_payment: {
        Args: {
          p_invoice_number?: string
          p_method: Database["public"]["Enums"]["payment_method"]
          p_note?: string
          p_org_id: string
          p_status: Database["public"]["Enums"]["payment_status"]
        }
        Returns: Json
      }
      assessment_progress: {
        Args: { p_assessment_id: string }
        Returns: {
          completed: number
          dimension: string
          group_key: string
          invited: number
          started: number
          suppressed: boolean
        }[]
      }
      association_stats: {
        Args: { p_association_id: string }
        Returns: {
          active: number
          awaiting_payment: number
          enrolled: number
          min_org_group_size: number
          reports_released: number
          surveys_closed: number
          surveys_live: number
          surveys_scheduled: number
        }[]
      }
      enroll_signup: {
        Args: { p_actor_id?: string; p_signup_id: string }
        Returns: Json
      }
      match_signup_member: {
        Args: {
          p_association_id: string
          p_domain: string
          p_member_ref: string
          p_normalized: string
        }
        Returns: {
          match_status: string
          member_id: string
          member_row_id: string
          org_name: string
          reason: string
          score: number
        }[]
      }
      propose_assessment_window: {
        Args: { p_end: string; p_organization_id: string; p_start: string }
        Returns: {
          approval_status: Database["public"]["Enums"]["assessment_approval"]
          closed_at: string | null
          created_at: string
          id: string
          instrument_version: string | null
          launched_at: string | null
          organization_id: string
          proposed_end: string | null
          proposed_start: string | null
          reminder_days: number[]
          reminder_days_before_close: number
          review_notes: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          rule_check: Json | null
          status: Database["public"]["Enums"]["assessment_status"]
          submitted_at: string | null
          submitted_by: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "assessments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      review_assessment: {
        Args: { p_assessment_id: string; p_decision: string; p_notes?: string }
        Returns: {
          approval_status: Database["public"]["Enums"]["assessment_approval"]
          closed_at: string | null
          created_at: string
          id: string
          instrument_version: string | null
          launched_at: string | null
          organization_id: string
          proposed_end: string | null
          proposed_start: string | null
          reminder_days: number[]
          reminder_days_before_close: number
          review_notes: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          rule_check: Json | null
          status: Database["public"]["Enums"]["assessment_status"]
          submitted_at: string | null
          submitted_by: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "assessments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      save_pricing_tiers: {
        Args: { p_association_id: string; p_tiers: Json }
        Returns: {
          association_id: string
          created_at: string
          currency: string
          id: string
          label: string
          max_orgs: number | null
          price_cents: number
          sort_order: number
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "pricing_tiers"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      set_payment_status: {
        Args: {
          p_amount_due_cents?: number
          p_invoice?: string
          p_method?: Database["public"]["Enums"]["payment_method"]
          p_notes?: string
          p_org_id: string
          p_status: Database["public"]["Enums"]["payment_status"]
        }
        Returns: Json
      }
      set_report_release: {
        Args: { p_release: boolean; p_report_id: string }
        Returns: {
          assessment_id: string
          content: NonNullable<Json>
          created_at: string
          executive_summary: string
          generated_at: string
          id: string
          methodology_version: string
          organization_id: string
          recommendations: string
          released_at: string | null
          released_by: string | null
          show_comments: boolean
          status: Database["public"]["Enums"]["report_status"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "reports"
          isOneToOne: true
          isSetofReturn: false
        }
      }
    }
    Enums: {
      app_role:
        | "super_admin"
        | "association_admin"
        | "org_admin"
        | "report_viewer"
      assessment_approval:
        | "draft"
        | "pending_review"
        | "approved"
        | "changes_requested"
      assessment_status:
        | "planning"
        | "scheduled"
        | "live"
        | "closed"
        | "cancelled"
      email_status: "queued" | "sent" | "suppressed" | "failed"
      invitation_status:
        | "pending"
        | "sent"
        | "opened"
        | "started"
        | "completed"
        | "bounced"
        | "opted_out"
      member_import_status:
        | "pending_mapping"
        | "completed"
        | "superseded"
        | "failed"
      org_status: "awaiting_payment" | "active" | "inactive"
      payment_method: "invoice" | "card"
      payment_status:
        | "not_required"
        | "awaiting_approval"
        | "invoice_sent"
        | "paid"
        | "waived"
      person_status:
        | "not_invited"
        | "invited"
        | "opened"
        | "started"
        | "completed"
        | "bounced"
        | "opted_out"
      report_status: "draft" | "released" | "withdrawn"
      role_level: "executive" | "senior_leader" | "manager" | "frontline"
      signup_match_status: "matched" | "fuzzy" | "no_match"
      signup_review_status:
        | "pending_review"
        | "auto_approved"
        | "approved"
        | "rejected"
        | "duplicate"
        | "enrollment_closed"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: [
        "super_admin",
        "association_admin",
        "org_admin",
        "report_viewer",
      ],
      assessment_approval: [
        "draft",
        "pending_review",
        "approved",
        "changes_requested",
      ],
      assessment_status: [
        "planning",
        "scheduled",
        "live",
        "closed",
        "cancelled",
      ],
      email_status: ["queued", "sent", "suppressed", "failed"],
      invitation_status: [
        "pending",
        "sent",
        "opened",
        "started",
        "completed",
        "bounced",
        "opted_out",
      ],
      member_import_status: [
        "pending_mapping",
        "completed",
        "superseded",
        "failed",
      ],
      org_status: ["awaiting_payment", "active", "inactive"],
      payment_method: ["invoice", "card"],
      payment_status: [
        "not_required",
        "awaiting_approval",
        "invoice_sent",
        "paid",
        "waived",
      ],
      person_status: [
        "not_invited",
        "invited",
        "opened",
        "started",
        "completed",
        "bounced",
        "opted_out",
      ],
      report_status: ["draft", "released", "withdrawn"],
      role_level: ["executive", "senior_leader", "manager", "frontline"],
      signup_match_status: ["matched", "fuzzy", "no_match"],
      signup_review_status: [
        "pending_review",
        "auto_approved",
        "approved",
        "rejected",
        "duplicate",
        "enrollment_closed",
      ],
    },
  },
} as const

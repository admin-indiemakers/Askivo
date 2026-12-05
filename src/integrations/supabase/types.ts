export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "14.18";
  };
  public: {
    Tables: {
      activity: {
        Row: {
          actor_id: string;
          created_at: string;
          id: string;
          on_behalf_of: string | null;
          project_id: string | null;
          text: string;
          workspace_id?: string;
        };
        Insert: {
          actor_id: string;
          created_at?: string;
          id?: string;
          on_behalf_of?: string | null;
          project_id?: string | null;
          text: string;
          workspace_id?: string;
        };
        Update: {
          actor_id?: string;
          created_at?: string;
          id?: string;
          on_behalf_of?: string | null;
          project_id?: string | null;
          text?: string;
          workspace_id?: string;
        };
        Relationships: [];
      };
      ai_actions: {
        Row: {
          created_at: string;
          id: string;
          input: Json;
          member_id: string | null;
          resolved_at: string | null;
          result: Json | null;
          status: string;
          summary: string;
          thread_id: string | null;
          tool: string;
          user_id: string;
          workspace_id?: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          input?: Json;
          member_id?: string | null;
          resolved_at?: string | null;
          result?: Json | null;
          status: string;
          summary?: string;
          thread_id?: string | null;
          tool: string;
          user_id?: string;
          workspace_id?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          input?: Json;
          member_id?: string | null;
          resolved_at?: string | null;
          result?: Json | null;
          status?: string;
          summary?: string;
          thread_id?: string | null;
          tool?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [];
      };
      ai_messages: {
        Row: {
          created_at: string;
          id: string;
          message: Json;
          thread_id: string;
          ui_id: string;
          user_id: string;
          workspace_id?: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          message: Json;
          thread_id: string;
          ui_id: string;
          user_id?: string;
          workspace_id?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          message?: Json;
          thread_id?: string;
          ui_id?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ai_messages_thread_id_fkey";
            columns: ["thread_id"];
            isOneToOne: false;
            referencedRelation: "ai_threads";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_threads: {
        Row: {
          created_at: string;
          id: string;
          title: string;
          updated_at: string;
          user_id: string;
          workspace_id?: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          title?: string;
          updated_at?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          title?: string;
          updated_at?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [];
      };
      ai_usage_logs: {
        Row: {
          completion_tokens: number;
          created_at: string;
          error_code: string | null;
          estimated_cost_cents: number;
          id: string;
          key_source: string;
          model: string;
          prompt_tokens: number;
          provider: string;
          status: string;
          total_tokens: number;
          user_id: string;
          workspace_id: string;
        };
        Insert: {
          completion_tokens?: number;
          created_at?: string;
          error_code?: string | null;
          estimated_cost_cents?: number;
          id?: string;
          key_source: string;
          model: string;
          prompt_tokens?: number;
          provider: string;
          status?: string;
          total_tokens?: number;
          user_id: string;
          workspace_id: string;
        };
        Update: {
          completion_tokens?: number;
          created_at?: string;
          error_code?: string | null;
          estimated_cost_cents?: number;
          id?: string;
          key_source?: string;
          model?: string;
          prompt_tokens?: number;
          provider?: string;
          status?: string;
          total_tokens?: number;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [];
      };
      beacon_connection: {
        Row: {
          allowed_user_ids: string[];
          encrypted_key: string;
          endpoint: string;
          id: boolean;
          updated_at: string;
          updated_by: string;
          workspace_id?: string;
        };
        Insert: {
          allowed_user_ids?: string[];
          encrypted_key: string;
          endpoint: string;
          id?: boolean;
          updated_at?: string;
          updated_by: string;
          workspace_id?: string;
        };
        Update: {
          allowed_user_ids?: string[];
          encrypted_key?: string;
          endpoint?: string;
          updated_at?: string;
          updated_by?: string;
          workspace_id?: string;
        };
        Relationships: [];
      };
      beacon_connections: {
        Row: {
          allowed_user_ids: string[];
          encrypted_key: string;
          endpoint: string;
          id: string;
          project_name: string;
          updated_at: string;
          updated_by: string;
          workspace_id?: string;
        };
        Insert: {
          allowed_user_ids?: string[];
          encrypted_key: string;
          endpoint: string;
          id?: string;
          project_name: string;
          updated_at?: string;
          updated_by: string;
          workspace_id?: string;
        };
        Update: {
          allowed_user_ids?: string[];
          encrypted_key?: string;
          endpoint?: string;
          project_name?: string;
          updated_at?: string;
          updated_by?: string;
          workspace_id?: string;
        };
        Relationships: [];
      };
      calendar_events: {
        Row: {
          attendee_ids: string[];
          created_at: string;
          created_by: string | null;
          date: string;
          description: string;
          end_time: string;
          id: string;
          location: string;
          meeting_url: string;
          project_id: string | null;
          start_time: string;
          title: string;
          updated_at: string;
          workspace_id?: string;
        };
        Insert: {
          attendee_ids?: string[];
          created_at?: string;
          created_by?: string | null;
          date: string;
          description?: string;
          end_time: string;
          id?: string;
          location?: string;
          meeting_url?: string;
          project_id?: string | null;
          start_time: string;
          title?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Update: {
          attendee_ids?: string[];
          created_at?: string;
          created_by?: string | null;
          date?: string;
          description?: string;
          end_time?: string;
          id?: string;
          location?: string;
          meeting_url?: string;
          project_id?: string | null;
          start_time?: string;
          title?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [];
      };
      crm_activities: {
        Row: {
          activity_at: string;
          company_id: string | null;
          completed: boolean;
          completed_at: string | null;
          contact_id: string | null;
          created_at: string;
          deal_id: string | null;
          description: string;
          due_date: string | null;
          id: string;
          is_reminder: boolean;
          outcome: string;
          owner_id: string | null;
          project_id: string | null;
          reminder_at: string | null;
          title: string;
          type: string;
          updated_at: string;
          workspace_id?: string;
        };
        Insert: {
          activity_at?: string;
          company_id?: string | null;
          completed?: boolean;
          completed_at?: string | null;
          contact_id?: string | null;
          created_at?: string;
          deal_id?: string | null;
          description?: string;
          due_date?: string | null;
          id?: string;
          is_reminder?: boolean;
          outcome?: string;
          owner_id?: string | null;
          project_id?: string | null;
          reminder_at?: string | null;
          title: string;
          type?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Update: {
          activity_at?: string;
          company_id?: string | null;
          completed?: boolean;
          completed_at?: string | null;
          contact_id?: string | null;
          created_at?: string;
          deal_id?: string | null;
          description?: string;
          due_date?: string | null;
          id?: string;
          is_reminder?: boolean;
          outcome?: string;
          owner_id?: string | null;
          project_id?: string | null;
          reminder_at?: string | null;
          title?: string;
          type?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [];
      };
      crm_companies: {
        Row: {
          company_size: string;
          created_at: string;
          created_by: string | null;
          id: string;
          industry: string;
          last_activity_at: string;
          name: string;
          notes: string;
          onboarding_checklist: Json;
          onboarding_progress: number;
          onboarding_status: string;
          owner_id: string | null;
          primary_contact_id: string | null;
          project_id: string | null;
          updated_at: string;
          website: string;
          workspace_id?: string;
        };
        Insert: {
          company_size?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          industry?: string;
          last_activity_at?: string;
          name: string;
          notes?: string;
          onboarding_checklist?: Json;
          onboarding_progress?: number;
          onboarding_status?: string;
          owner_id?: string | null;
          primary_contact_id?: string | null;
          project_id?: string | null;
          updated_at?: string;
          website?: string;
          workspace_id?: string;
        };
        Update: {
          company_size?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          industry?: string;
          last_activity_at?: string;
          name?: string;
          notes?: string;
          onboarding_checklist?: Json;
          onboarding_progress?: number;
          onboarding_status?: string;
          owner_id?: string | null;
          primary_contact_id?: string | null;
          project_id?: string | null;
          updated_at?: string;
          website?: string;
          workspace_id?: string;
        };
        Relationships: [];
      };
      crm_contacts: {
        Row: {
          company_id: string | null;
          created_at: string;
          created_by: string | null;
          designation: string;
          email: string;
          id: string;
          last_contacted_at: string | null;
          name: string;
          notes: string;
          owner_id: string | null;
          phone: string;
          project_id: string | null;
          status: string;
          updated_at: string;
          workspace_id?: string;
        };
        Insert: {
          company_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          designation?: string;
          email?: string;
          id?: string;
          last_contacted_at?: string | null;
          name: string;
          notes?: string;
          owner_id?: string | null;
          phone?: string;
          project_id?: string | null;
          status?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Update: {
          company_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          designation?: string;
          email?: string;
          id?: string;
          last_contacted_at?: string | null;
          name?: string;
          notes?: string;
          owner_id?: string | null;
          phone?: string;
          project_id?: string | null;
          status?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [];
      };
      crm_deals: {
        Row: {
          assignee_id: string | null;
          closed_at: string | null;
          company_id: string | null;
          contact_id: string | null;
          created_at: string;
          currency: string;
          follow_up_date: string;
          id: string;
          kind: string;
          notes: string;
          priority: string;
          project_id: string | null;
          reporter_id: string | null;
          source: string;
          stage: string;
          title: string;
          updated_at: string;
          value: number;
          workspace_id?: string;
        };
        Insert: {
          assignee_id?: string | null;
          closed_at?: string | null;
          company_id?: string | null;
          contact_id?: string | null;
          created_at?: string;
          currency?: string;
          follow_up_date?: string;
          id?: string;
          kind?: string;
          notes?: string;
          priority?: string;
          project_id?: string | null;
          reporter_id?: string | null;
          source?: string;
          stage?: string;
          title: string;
          updated_at?: string;
          value?: number;
          workspace_id?: string;
        };
        Update: {
          assignee_id?: string | null;
          closed_at?: string | null;
          company_id?: string | null;
          contact_id?: string | null;
          created_at?: string;
          currency?: string;
          follow_up_date?: string;
          id?: string;
          kind?: string;
          notes?: string;
          priority?: string;
          project_id?: string | null;
          reporter_id?: string | null;
          source?: string;
          stage?: string;
          title?: string;
          updated_at?: string;
          value?: number;
          workspace_id?: string;
        };
        Relationships: [];
      };
      docs: {
        Row: {
          author_id: string | null;
          category?: string;
          content?: string;
          created_at?: string;
          description?: string;
          doc_type?: string;
          file_name?: string | null;
          file_path?: string | null;
          file_size?: number | null;
          id: string;
          mime_type?: string | null;
          project_id: string | null;
          title: string;
          updated_at: string;
          workspace_id?: string;
        };
        Insert: {
          author_id?: string | null;
          category?: string;
          content?: string;
          created_at?: string;
          description?: string;
          doc_type?: string;
          file_name?: string | null;
          file_path?: string | null;
          file_size?: number | null;
          id?: string;
          mime_type?: string | null;
          project_id?: string | null;
          title: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Update: {
          author_id?: string | null;
          category?: string;
          content?: string;
          created_at?: string;
          description?: string;
          doc_type?: string;
          file_name?: string | null;
          file_path?: string | null;
          file_size?: number | null;
          id?: string;
          mime_type?: string | null;
          project_id?: string | null;
          title?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [];
      };
      members: {
        Row: {
          availability: string;
          color: string;
          created_at: string;
          email: string | null;
          id: string;
          initials: string;
          name: string;
          role: string;
          user_id: string | null;
          workspace_id?: string;
        };
        Insert: {
          availability?: string;
          color?: string;
          created_at?: string;
          email?: string | null;
          id?: string;
          initials?: string;
          name: string;
          role?: string;
          user_id?: string | null;
          workspace_id?: string;
        };
        Update: {
          availability?: string;
          color?: string;
          created_at?: string;
          email?: string | null;
          id?: string;
          initials?: string;
          name?: string;
          role?: string;
          user_id?: string | null;
          workspace_id?: string;
        };
        Relationships: [];
      };
      notes: {
        Row: {
          archived: boolean;
          color: string;
          content: string;
          created_at: string;
          folder: string;
          id: string;
          pinned: boolean;
          project_id: string | null;
          tags: string[];
          title: string;
          updated_at: string;
          user_id: string;
          workspace_id?: string;
        };
        Insert: {
          archived?: boolean;
          color?: string;
          content?: string;
          created_at?: string;
          folder?: string;
          id?: string;
          pinned?: boolean;
          project_id?: string | null;
          tags?: string[];
          title?: string;
          updated_at?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Update: {
          archived?: boolean;
          color?: string;
          content?: string;
          created_at?: string;
          folder?: string;
          id?: string;
          pinned?: boolean;
          project_id?: string | null;
          tags?: string[];
          title?: string;
          updated_at?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [];
      };
      notifications: {
        Row: {
          created_at: string;
          id: string;
          kind: string;
          project_id: string | null;
          read: boolean;
          recipient_id: string | null;
          text: string;
          workspace_id?: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          kind?: string;
          project_id?: string | null;
          read?: boolean;
          recipient_id?: string | null;
          text: string;
          workspace_id?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          kind?: string;
          project_id?: string | null;
          read?: boolean;
          recipient_id?: string | null;
          text?: string;
          workspace_id?: string;
        };
        Relationships: [];
      };
      platform_admins: {
        Row: {
          created_at: string;
          created_by: string | null;
          last_login_at: string | null;
          mfa_enabled: boolean;
          role: string;
          status: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          last_login_at?: string | null;
          mfa_enabled?: boolean;
          role?: string;
          status?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          last_login_at?: string | null;
          mfa_enabled?: boolean;
          role?: string;
          status?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      platform_ai_secrets: {
        Row: {
          default_model: string;
          encrypted_key: string;
          id: string;
          is_active: boolean;
          masked_key: string;
          provider: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          default_model?: string;
          encrypted_key: string;
          id?: string;
          is_active?: boolean;
          masked_key?: string;
          provider: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          default_model?: string;
          encrypted_key?: string;
          id?: string;
          is_active?: boolean;
          masked_key?: string;
          provider?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      platform_audit_logs: {
        Row: {
          action: string;
          actor_email: string;
          actor_role: string;
          actor_user_id: string | null;
          category: string;
          created_at: string;
          details: Json;
          id: string;
          status: string;
          workspace_id: string | null;
        };
        Insert: {
          action: string;
          actor_email?: string;
          actor_role?: string;
          actor_user_id?: string | null;
          category?: string;
          created_at?: string;
          details?: Json;
          id?: string;
          status?: string;
          workspace_id?: string | null;
        };
        Update: {
          action?: string;
          actor_email?: string;
          actor_role?: string;
          actor_user_id?: string | null;
          category?: string;
          created_at?: string;
          details?: Json;
          id?: string;
          status?: string;
          workspace_id?: string | null;
        };
        Relationships: [];
      };
      platform_settings: {
        Row: {
          id: boolean;
          settings: Json;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          id?: boolean;
          settings?: Json;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          id?: boolean;
          settings?: Json;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      platform_support_messages: {
        Row: {
          attachments: Json;
          body: string;
          created_at: string;
          id: string;
          sender_name: string;
          sender_role: string;
          sender_user_id: string | null;
          ticket_id: string;
          workspace_id: string;
        };
        Insert: {
          attachments?: Json;
          body: string;
          created_at?: string;
          id?: string;
          sender_name: string;
          sender_role: string;
          sender_user_id?: string | null;
          ticket_id: string;
          workspace_id: string;
        };
        Update: {
          attachments?: Json;
          body?: string;
          created_at?: string;
          id?: string;
          sender_name?: string;
          sender_role?: string;
          sender_user_id?: string | null;
          ticket_id?: string;
          workspace_id?: string;
        };
        Relationships: [];
      };
      platform_support_tickets: {
        Row: {
          assigned_admin_user_id: string | null;
          category: string;
          created_at: string;
          created_by_email: string;
          created_by_name: string;
          created_by_user_id: string;
          id: string;
          priority: string;
          resolution_notes: string;
          resolved_at: string | null;
          status: string;
          subject: string;
          updated_at: string;
          workspace_id: string;
        };
        Insert: {
          assigned_admin_user_id?: string | null;
          category?: string;
          created_at?: string;
          created_by_email: string;
          created_by_name: string;
          created_by_user_id: string;
          id?: string;
          priority?: string;
          resolution_notes?: string;
          resolved_at?: string | null;
          status?: string;
          subject: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          assigned_admin_user_id?: string | null;
          category?: string;
          created_at?: string;
          created_by_email?: string;
          created_by_name?: string;
          created_by_user_id?: string;
          id?: string;
          priority?: string;
          resolution_notes?: string;
          resolved_at?: string | null;
          status?: string;
          subject?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [];
      };
      platform_user_profiles: {
        Row: {
          created_at: string;
          email: string;
          full_name: string;
          last_active_at: string | null;
          session_revoked_after: string | null;
          status: string;
          suspended_at: string | null;
          suspension_reason: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          email: string;
          full_name?: string;
          last_active_at?: string | null;
          session_revoked_after?: string | null;
          status?: string;
          suspended_at?: string | null;
          suspension_reason?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          email?: string;
          full_name?: string;
          last_active_at?: string | null;
          session_revoked_after?: string | null;
          status?: string;
          suspended_at?: string | null;
          suspension_reason?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      projects: {
        Row: {
          color: string;
          created_at: string;
          deadline: string;
          description: string;
          id: string;
          member_ids: string[];
          milestones: Json;
          name: string;
          owner_id: string | null;
          priority: string;
          start_date: string;
          status: string;
          workspace_id?: string;
        };
        Insert: {
          color?: string;
          created_at?: string;
          deadline?: string;
          description?: string;
          id?: string;
          member_ids?: string[];
          milestones?: Json;
          name: string;
          owner_id?: string | null;
          priority?: string;
          start_date?: string;
          status?: string;
          workspace_id?: string;
        };
        Update: {
          color?: string;
          created_at?: string;
          deadline?: string;
          description?: string;
          id?: string;
          member_ids?: string[];
          milestones?: Json;
          name?: string;
          owner_id?: string | null;
          priority?: string;
          start_date?: string;
          status?: string;
          workspace_id?: string;
        };
        Relationships: [];
      };
      saas_plans: {
        Row: {
          ai_spend_limit_cents: number;
          annual_price_cents: number;
          created_at: string;
          description: string;
          entitlements: Json;
          id: string;
          is_active: boolean;
          is_default: boolean;
          max_members: number;
          max_projects: number;
          max_storage_mb: number;
          monthly_ai_requests: number;
          monthly_ai_tokens: number;
          monthly_price_cents: number;
          name: string;
          slug: string;
          sort_order: number;
          updated_at: string;
        };
        Insert: {
          ai_spend_limit_cents?: number;
          annual_price_cents?: number;
          created_at?: string;
          description?: string;
          entitlements?: Json;
          id: string;
          is_active?: boolean;
          is_default?: boolean;
          max_members?: number;
          max_projects?: number;
          max_storage_mb?: number;
          monthly_ai_requests?: number;
          monthly_ai_tokens?: number;
          monthly_price_cents?: number;
          name: string;
          slug: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          ai_spend_limit_cents?: number;
          annual_price_cents?: number;
          created_at?: string;
          description?: string;
          entitlements?: Json;
          id?: string;
          is_active?: boolean;
          is_default?: boolean;
          max_members?: number;
          max_projects?: number;
          max_storage_mb?: number;
          monthly_ai_requests?: number;
          monthly_ai_tokens?: number;
          monthly_price_cents?: number;
          name?: string;
          slug?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      support_access_sessions: {
        Row: {
          created_at: string;
          expires_at: string;
          id: string;
          reason: string;
          revoked_at: string | null;
          status: string;
          super_admin_user_id: string;
          ticket_id: string | null;
          workspace_id: string;
        };
        Insert: {
          created_at?: string;
          expires_at?: string;
          id?: string;
          reason: string;
          revoked_at?: string | null;
          status?: string;
          super_admin_user_id: string;
          ticket_id?: string | null;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          expires_at?: string;
          id?: string;
          reason?: string;
          revoked_at?: string | null;
          status?: string;
          super_admin_user_id?: string;
          ticket_id?: string | null;
          workspace_id?: string;
        };
        Relationships: [];
      };
      tasks: {
        Row: {
          assignee_id: string | null;
          comments: Json;
          created_at: string;
          depends_on: string[];
          description: string;
          doc_ids: string[];
          due_date: string;
          id: string;
          labels: string[];
          priority: string;
          project_id: string;
          reporter_id: string | null;
          start_date: string;
          status: string;
          subtasks: Json;
          title: string;
          updated_at: string;
          workspace_id?: string;
        };
        Insert: {
          assignee_id?: string | null;
          comments?: Json;
          created_at?: string;
          depends_on?: string[];
          description?: string;
          doc_ids?: string[];
          due_date?: string;
          id?: string;
          labels?: string[];
          priority?: string;
          project_id: string;
          reporter_id?: string | null;
          start_date?: string;
          status?: string;
          subtasks?: Json;
          title: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Update: {
          assignee_id?: string | null;
          comments?: Json;
          created_at?: string;
          depends_on?: string[];
          description?: string;
          doc_ids?: string[];
          due_date?: string;
          id?: string;
          labels?: string[];
          priority?: string;
          project_id?: string;
          reporter_id?: string | null;
          start_date?: string;
          status?: string;
          subtasks?: Json;
          title?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [];
      };
      testing_github_connections: {
        Row: {
          auto_create_github_issues: boolean;
          auto_sync_comments: boolean;
          connected: boolean;
          last_error: string | null;
          last_synced_at: string | null;
          project_id: string;
          repo_name: string;
          repo_owner: string;
          status_label_map: Json;
          sync_mode: string;
          updated_at: string;
          workspace_id?: string;
        };
        Insert: {
          auto_create_github_issues?: boolean;
          auto_sync_comments?: boolean;
          connected?: boolean;
          last_error?: string | null;
          last_synced_at?: string | null;
          project_id: string;
          repo_name?: string;
          repo_owner?: string;
          status_label_map?: Json;
          sync_mode?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Update: {
          auto_create_github_issues?: boolean;
          auto_sync_comments?: boolean;
          connected?: boolean;
          last_error?: string | null;
          last_synced_at?: string | null;
          project_id?: string;
          repo_name?: string;
          repo_owner?: string;
          status_label_map?: Json;
          sync_mode?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [];
      };
      testing_issue_comments: {
        Row: {
          author_id: string | null;
          body: string;
          created_at: string;
          id: string;
          issue_id: string;
          mentions: string[];
          workspace_id?: string;
        };
        Insert: {
          author_id?: string | null;
          body: string;
          created_at?: string;
          id: string;
          issue_id: string;
          mentions?: string[];
          workspace_id?: string;
        };
        Update: {
          author_id?: string | null;
          body?: string;
          created_at?: string;
          id?: string;
          issue_id?: string;
          mentions?: string[];
          workspace_id?: string;
        };
        Relationships: [];
      };
      testing_issue_history: {
        Row: {
          action: string;
          actor_id: string | null;
          created_at: string;
          from_value: string | null;
          id: string;
          issue_id: string;
          reason: string;
          to_value: string | null;
          workspace_id?: string;
        };
        Insert: {
          action: string;
          actor_id?: string | null;
          created_at?: string;
          from_value?: string | null;
          id: string;
          issue_id: string;
          reason?: string;
          to_value?: string | null;
          workspace_id?: string;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          created_at?: string;
          from_value?: string | null;
          id?: string;
          issue_id?: string;
          reason?: string;
          to_value?: string | null;
          workspace_id?: string;
        };
        Relationships: [];
      };
      testing_issues: {
        Row: {
          actual_result: string;
          affected_module: string;
          app_version: string;
          archived: boolean;
          assignee_id: string | null;
          attachments: Json;
          browser: string;
          category: string;
          created_at: string;
          description: string;
          device: string;
          due_date: string | null;
          duplicate_of_id: string | null;
          environment: string;
          expected_result: string;
          github_branch: string | null;
          github_issue_number: number | null;
          github_issue_url: string | null;
          github_pr_url: string | null;
          github_sync_status: string;
          id: string;
          issue_key: string;
          labels: string[];
          os: string;
          priority: string;
          project_id: string;
          related_issue_ids: string[];
          related_task_ids: string[];
          reporter_id: string | null;
          reproducibility: string;
          severity: string;
          status: string;
          status_reason: string;
          steps_to_reproduce: string;
          title: string;
          updated_at: string;
          url: string;
          workspace_id?: string;
        };
        Insert: {
          actual_result?: string;
          affected_module?: string;
          app_version?: string;
          archived?: boolean;
          assignee_id?: string | null;
          attachments?: Json;
          browser?: string;
          category?: string;
          created_at?: string;
          description?: string;
          device?: string;
          due_date?: string | null;
          duplicate_of_id?: string | null;
          environment?: string;
          expected_result?: string;
          github_branch?: string | null;
          github_issue_number?: number | null;
          github_issue_url?: string | null;
          github_pr_url?: string | null;
          github_sync_status?: string;
          id: string;
          issue_key: string;
          labels?: string[];
          os?: string;
          priority?: string;
          project_id: string;
          related_issue_ids?: string[];
          related_task_ids?: string[];
          reporter_id?: string | null;
          reproducibility?: string;
          severity?: string;
          status?: string;
          status_reason?: string;
          steps_to_reproduce?: string;
          title: string;
          updated_at?: string;
          url?: string;
          workspace_id?: string;
        };
        Update: {
          actual_result?: string;
          affected_module?: string;
          app_version?: string;
          archived?: boolean;
          assignee_id?: string | null;
          attachments?: Json;
          browser?: string;
          category?: string;
          created_at?: string;
          description?: string;
          device?: string;
          due_date?: string | null;
          duplicate_of_id?: string | null;
          environment?: string;
          expected_result?: string;
          github_branch?: string | null;
          github_issue_number?: number | null;
          github_issue_url?: string | null;
          github_pr_url?: string | null;
          github_sync_status?: string;
          id?: string;
          issue_key?: string;
          labels?: string[];
          os?: string;
          priority?: string;
          project_id?: string;
          related_issue_ids?: string[];
          related_task_ids?: string[];
          reporter_id?: string | null;
          reproducibility?: string;
          severity?: string;
          status?: string;
          status_reason?: string;
          steps_to_reproduce?: string;
          title?: string;
          updated_at?: string;
          url?: string;
          workspace_id?: string;
        };
        Relationships: [];
      };
      user_roles: {
        Row: {
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
          workspace_id?: string;
        };
        Insert: {
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id: string;
          workspace_id?: string;
        };
        Update: {
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [];
      };
      workspace_ai_secrets: {
        Row: {
          default_model: string;
          encrypted_key: string;
          masked_key: string;
          provider: string;
          updated_at: string;
          updated_by: string | null;
          workspace_id: string;
        };
        Insert: {
          default_model?: string;
          encrypted_key: string;
          masked_key?: string;
          provider?: string;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id: string;
        };
        Update: {
          default_model?: string;
          encrypted_key?: string;
          masked_key?: string;
          provider?: string;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id?: string;
        };
        Relationships: [];
      };
      workspace_invitations: {
        Row: {
          accepted_at: string | null;
          accepted_by: string | null;
          created_at: string;
          email: string;
          expires_at: string;
          id: string;
          invited_by: string | null;
          name: string;
          role: Database["public"]["Enums"]["app_role"];
          status: string;
          token_hash: string;
          workspace_id: string;
        };
        Insert: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          created_at?: string;
          email: string;
          expires_at?: string;
          id?: string;
          invited_by?: string | null;
          name?: string;
          role?: Database["public"]["Enums"]["app_role"];
          status?: string;
          token_hash: string;
          workspace_id: string;
        };
        Update: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          created_at?: string;
          email?: string;
          expires_at?: string;
          id?: string;
          invited_by?: string | null;
          name?: string;
          role?: Database["public"]["Enums"]["app_role"];
          status?: string;
          token_hash?: string;
          workspace_id?: string;
        };
        Relationships: [];
      };
      workspace_memberships: {
        Row: {
          created_at: string;
          id: string;
          last_active_at: string | null;
          role: Database["public"]["Enums"]["app_role"];
          status: string;
          user_id: string;
          workspace_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          last_active_at?: string | null;
          role?: Database["public"]["Enums"]["app_role"];
          status?: string;
          user_id: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          last_active_at?: string | null;
          role?: Database["public"]["Enums"]["app_role"];
          status?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [];
      };
      workspace_settings_store: {
        Row: {
          settings: Json;
          updated_at: string;
          updated_by: string | null;
          workspace_id: string;
        };
        Insert: {
          settings?: Json;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id: string;
        };
        Update: {
          settings?: Json;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id?: string;
        };
        Relationships: [];
      };
      workspace_subscription_history: {
        Row: {
          actor_user_id: string | null;
          created_at: string;
          id: string;
          new_plan_id: string;
          new_status: string;
          previous_plan_id: string | null;
          previous_status: string | null;
          reason: string;
          workspace_id: string;
        };
        Insert: {
          actor_user_id?: string | null;
          created_at?: string;
          id?: string;
          new_plan_id: string;
          new_status: string;
          previous_plan_id?: string | null;
          previous_status?: string | null;
          reason?: string;
          workspace_id: string;
        };
        Update: {
          actor_user_id?: string | null;
          created_at?: string;
          id?: string;
          new_plan_id?: string;
          new_status?: string;
          previous_plan_id?: string | null;
          previous_status?: string | null;
          reason?: string;
          workspace_id?: string;
        };
        Relationships: [];
      };
      workspace_subscriptions: {
        Row: {
          billing_cycle: string;
          canceled_at: string | null;
          id: string;
          notes: string;
          payment_status: string;
          plan_id: string;
          renews_at: string | null;
          started_at: string;
          status: string;
          trial_ends_at: string | null;
          updated_at: string;
          workspace_id: string;
        };
        Insert: {
          billing_cycle?: string;
          canceled_at?: string | null;
          id?: string;
          notes?: string;
          payment_status?: string;
          plan_id: string;
          renews_at?: string | null;
          started_at?: string;
          status?: string;
          trial_ends_at?: string | null;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          billing_cycle?: string;
          canceled_at?: string | null;
          id?: string;
          notes?: string;
          payment_status?: string;
          plan_id?: string;
          renews_at?: string | null;
          started_at?: string;
          status?: string;
          trial_ends_at?: string | null;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [];
      };
      workspaces: {
        Row: {
          ai_policy: Json;
          archived_at: string | null;
          company_email: string;
          company_name: string;
          country: string;
          created_at: string;
          created_by: string | null;
          description: string;
          feature_overrides: Json;
          id: string;
          industry: string;
          last_activity_at: string;
          limit_overrides: Json;
          logo_url: string | null;
          name: string;
          plan_id: string | null;
          slug: string;
          status: string;
          storage_used_bytes: number;
          suspended_at: string | null;
          suspension_reason: string;
          timezone: string;
          updated_at: string;
        };
        Insert: {
          ai_policy?: Json;
          archived_at?: string | null;
          company_email?: string;
          company_name: string;
          country?: string;
          created_at?: string;
          created_by?: string | null;
          description?: string;
          feature_overrides?: Json;
          id?: string;
          industry?: string;
          last_activity_at?: string;
          limit_overrides?: Json;
          logo_url?: string | null;
          name: string;
          plan_id?: string | null;
          slug: string;
          status?: string;
          storage_used_bytes?: number;
          suspended_at?: string | null;
          suspension_reason?: string;
          timezone?: string;
          updated_at?: string;
        };
        Update: {
          ai_policy?: Json;
          archived_at?: string | null;
          company_email?: string;
          company_name?: string;
          country?: string;
          created_at?: string;
          created_by?: string | null;
          description?: string;
          feature_overrides?: Json;
          id?: string;
          industry?: string;
          last_activity_at?: string;
          limit_overrides?: Json;
          logo_url?: string | null;
          name?: string;
          plan_id?: string | null;
          slug?: string;
          status?: string;
          storage_used_bytes?: number;
          suspended_at?: string | null;
          suspension_reason?: string;
          timezone?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      accept_workspace_invitation: { Args: { _token: string }; Returns: Json };
      bootstrap_super_admin: { Args: { _email: string }; Returns: string };
      can_access_workspace: {
        Args: { _user_id?: string; _workspace_id: string };
        Returns: boolean;
      };
      create_self_serve_workspace: {
        Args: { _company_name: string; _slug: string; _workspace_name: string };
        Returns: Json;
      };
      current_member_id: { Args: never; Returns: string };
      get_invitation_preview: { Args: { _token: string }; Returns: Json };
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"];
          _user_id: string;
        };
        Returns: boolean;
      };
      has_workspace_support_access: {
        Args: { _user_id?: string; _workspace_id: string };
        Returns: boolean;
      };
      is_manager: { Args: { _user_id: string }; Returns: boolean };
      is_platform_staff: { Args: { _user_id?: string }; Returns: boolean };
      is_super_admin: { Args: { _user_id?: string }; Returns: boolean };
      is_workspace_admin: {
        Args: { _user_id?: string; _workspace_id: string };
        Returns: boolean;
      };
      is_workspace_manager: {
        Args: { _user_id?: string; _workspace_id: string };
        Returns: boolean;
      };
      is_workspace_member: {
        Args: { _user_id?: string; _workspace_id: string };
        Returns: boolean;
      };
    };
    Enums: {
      app_role: "admin" | "manager" | "member";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "manager", "member"],
    },
  },
} as const;

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      ai_usage_daily: {
        Row: {
          action: string
          updated_at: string
          usage_count: number
          usage_date: string
          user_id: string
        }
        Insert: {
          action: string
          updated_at?: string
          usage_count?: number
          usage_date: string
          user_id: string
        }
        Update: {
          action?: string
          updated_at?: string
          usage_count?: number
          usage_date?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_usage_daily_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_usage_events: {
        Row: {
          action: string
          created_at: string
          duration_ms: number | null
          error_message: string | null
          extraction_source: string | null
          gemini_cost_usd: number
          guest_install_id: string | null
          id: string
          metadata: Json
          model: string | null
          output_tokens: number
          platform: string | null
          prompt_tokens: number
          scrapecreators_cost_usd: number
          scrapecreators_credits: number
          status: string
          thinking_tokens: number
          tokens_charged: number
          total_cost_usd: number
          total_tokens: number
          user_id: string | null
        }
        Insert: {
          action: string
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          extraction_source?: string | null
          gemini_cost_usd?: number
          guest_install_id?: string | null
          id?: string
          metadata?: Json
          model?: string | null
          output_tokens?: number
          platform?: string | null
          prompt_tokens?: number
          scrapecreators_cost_usd?: number
          scrapecreators_credits?: number
          status: string
          thinking_tokens?: number
          tokens_charged?: number
          total_cost_usd?: number
          total_tokens?: number
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          extraction_source?: string | null
          gemini_cost_usd?: number
          guest_install_id?: string | null
          id?: string
          metadata?: Json
          model?: string | null
          output_tokens?: number
          platform?: string | null
          prompt_tokens?: number
          scrapecreators_cost_usd?: number
          scrapecreators_credits?: number
          status?: string
          thinking_tokens?: number
          tokens_charged?: number
          total_cost_usd?: number
          total_tokens?: number
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_usage_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ask_recipe_cooks: {
        Row: {
          ask_recipe_id: string
          given_at: string
          user_id: string
        }
        Insert: {
          ask_recipe_id: string
          given_at?: string
          user_id: string
        }
        Update: {
          ask_recipe_id?: string
          given_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ask_recipe_cooks_ask_recipe_id_fkey"
            columns: ["ask_recipe_id"]
            isOneToOne: false
            referencedRelation: "ask_recipes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ask_recipe_cooks_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ask_recipes: {
        Row: {
          created_at: string
          dish: string
          id: string
          language: string
          recipe: Json
          reuse_key: string
          times_given: number
        }
        Insert: {
          created_at?: string
          dish: string
          id?: string
          language: string
          recipe: Json
          reuse_key: string
          times_given?: number
        }
        Update: {
          created_at?: string
          dish?: string
          id?: string
          language?: string
          recipe?: Json
          reuse_key?: string
          times_given?: number
        }
        Relationships: []
      }
      collection_recipes: {
        Row: {
          collection_id: string
          created_at: string
          recipe_id: string
        }
        Insert: {
          collection_id: string
          created_at?: string
          recipe_id: string
        }
        Update: {
          collection_id?: string
          created_at?: string
          recipe_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "collection_recipes_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "collections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_recipes_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
        ]
      }
      collection_share_recipes: {
        Row: {
          id: string
          position: number
          recipe_id: string
          snapshot: Json
          token: string
        }
        Insert: {
          id?: string
          position: number
          recipe_id: string
          snapshot: Json
          token: string
        }
        Update: {
          id?: string
          position?: number
          recipe_id?: string
          snapshot?: Json
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "collection_share_recipes_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_share_recipes_token_fkey"
            columns: ["token"]
            isOneToOne: false
            referencedRelation: "collection_shares"
            referencedColumns: ["token"]
          },
        ]
      }
      collection_share_saves: {
        Row: {
          collection_id: string | null
          created_at: string
          recipes_added: number
          saved_by: string
          token: string
        }
        Insert: {
          collection_id?: string | null
          created_at?: string
          recipes_added?: number
          saved_by: string
          token: string
        }
        Update: {
          collection_id?: string | null
          created_at?: string
          recipes_added?: number
          saved_by?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "collection_share_saves_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "collections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_share_saves_saved_by_fkey"
            columns: ["saved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_share_saves_token_fkey"
            columns: ["token"]
            isOneToOne: false
            referencedRelation: "collection_shares"
            referencedColumns: ["token"]
          },
        ]
      }
      collection_shares: {
        Row: {
          collection_id: string
          created_at: string
          created_by: string
          name: string
          token: string
          updated_at: string
        }
        Insert: {
          collection_id: string
          created_at?: string
          created_by: string
          name: string
          token: string
          updated_at?: string
        }
        Update: {
          collection_id?: string
          created_at?: string
          created_by?: string
          name?: string
          token?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "collection_shares_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: true
            referencedRelation: "collections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_shares_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      collections: {
        Row: {
          created_at: string
          id: string
          name: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "collections_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      cover_copy_queue: {
        Row: {
          attempts: number
          next_try_at: string
          path: string
        }
        Insert: {
          attempts?: number
          next_try_at?: string
          path: string
        }
        Update: {
          attempts?: number
          next_try_at?: string
          path?: string
        }
        Relationships: []
      }
      credit_reservations: {
        Row: {
          amount: number
          compensation_attempts: number
          compensation_last_error: string | null
          compensation_reason: string | null
          compensation_requested_at: string | null
          created_at: string
          finalized_at: string | null
          id: string
          idempotency_key: string
          refunded_at: string | null
          source: string
          status: string
          user_id: string
          year_month: string
        }
        Insert: {
          amount?: number
          compensation_attempts?: number
          compensation_last_error?: string | null
          compensation_reason?: string | null
          compensation_requested_at?: string | null
          created_at?: string
          finalized_at?: string | null
          id?: string
          idempotency_key: string
          refunded_at?: string | null
          source: string
          status?: string
          user_id: string
          year_month: string
        }
        Update: {
          amount?: number
          compensation_attempts?: number
          compensation_last_error?: string | null
          compensation_reason?: string | null
          compensation_requested_at?: string | null
          created_at?: string
          finalized_at?: string | null
          id?: string
          idempotency_key?: string
          refunded_at?: string | null
          source?: string
          status?: string
          user_id?: string
          year_month?: string
        }
        Relationships: [
          {
            foreignKeyName: "credit_reservations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      email_sends: {
        Row: {
          dedupe_key: string
          id: number
          kind: string
          resend_id: string | null
          sent_at: string
          user_id: string | null
        }
        Insert: {
          dedupe_key: string
          id?: never
          kind: string
          resend_id?: string | null
          sent_at?: string
          user_id?: string | null
        }
        Update: {
          dedupe_key?: string
          id?: never
          kind?: string
          resend_id?: string | null
          sent_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      embedding_queue: {
        Row: {
          attempts: number
          next_try_at: string
          row_id: string
          source: string
        }
        Insert: {
          attempts?: number
          next_try_at?: string
          row_id: string
          source: string
        }
        Update: {
          attempts?: number
          next_try_at?: string
          row_id?: string
          source?: string
        }
        Relationships: []
      }
      event_dishes: {
        Row: {
          added_by_host: boolean
          card_id: string | null
          course: string
          created_at: string
          event_id: string
          id: string
          listed_at: string | null
          listed_times: number | null
          position: number
          recipe_id: string | null
          title: string
        }
        Insert: {
          added_by_host?: boolean
          card_id?: string | null
          course: string
          created_at?: string
          event_id: string
          id?: string
          listed_at?: string | null
          listed_times?: number | null
          position?: number
          recipe_id?: string | null
          title: string
        }
        Update: {
          added_by_host?: boolean
          card_id?: string | null
          course?: string
          created_at?: string
          event_id?: string
          id?: string
          listed_at?: string | null
          listed_times?: number | null
          position?: number
          recipe_id?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_dishes_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "recipe_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_dishes_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_dishes_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
        ]
      }
      event_shares: {
        Row: {
          created_at: string
          event_id: string
          include_recipes: boolean
          token: string
        }
        Insert: {
          created_at?: string
          event_id: string
          include_recipes?: boolean
          token?: string
        }
        Update: {
          created_at?: string
          event_id?: string
          include_recipes?: boolean
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_shares_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          courses: Json
          created_at: string
          event_date: string
          id: string
          missing_appliances: string[]
          name: string
          needs: Json
          people: number
          updated_at: string
          user_id: string
        }
        Insert: {
          courses?: Json
          created_at?: string
          event_date: string
          id?: string
          missing_appliances?: string[]
          name: string
          needs?: Json
          people: number
          updated_at?: string
          user_id?: string
        }
        Update: {
          courses?: Json
          created_at?: string
          event_date?: string
          id?: string
          missing_appliances?: string[]
          name?: string
          needs?: Json
          people?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      extract_usage_monthly: {
        Row: {
          extract_count: number
          updated_at: string
          user_id: string
          year_month: string
        }
        Insert: {
          extract_count?: number
          updated_at?: string
          user_id: string
          year_month: string
        }
        Update: {
          extract_count?: number
          updated_at?: string
          user_id?: string
          year_month?: string
        }
        Relationships: [
          {
            foreignKeyName: "extract_usage_monthly_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      failed_imports: {
        Row: {
          agent_cost_usd: number
          agent_finding: string | null
          agent_next_at: string
          agent_runs: number
          agent_started_at: string | null
          agent_state: string
          alerted_at: string | null
          bug_id: string | null
          closed_at: string | null
          closed_by: string | null
          email_if_unseen: boolean
          error_message: string | null
          failure_code: string
          first_failed_at: string
          id: string
          language: string | null
          last_failed_at: string
          link_key: string
          message_id: string | null
          platform: string
          proposal: Json | null
          proposal_from: string | null
          proposal_reason: string | null
          proposal_recipe_id: string | null
          recipe_id: string | null
          status: string
          tries: number
          url: string
          user_id: string
        }
        Insert: {
          agent_cost_usd?: number
          agent_finding?: string | null
          agent_next_at?: string
          agent_runs?: number
          agent_started_at?: string | null
          agent_state?: string
          alerted_at?: string | null
          bug_id?: string | null
          closed_at?: string | null
          closed_by?: string | null
          email_if_unseen?: boolean
          error_message?: string | null
          failure_code: string
          first_failed_at?: string
          id?: string
          language?: string | null
          last_failed_at?: string
          link_key: string
          message_id?: string | null
          platform: string
          proposal?: Json | null
          proposal_from?: string | null
          proposal_reason?: string | null
          proposal_recipe_id?: string | null
          recipe_id?: string | null
          status?: string
          tries?: number
          url: string
          user_id: string
        }
        Update: {
          agent_cost_usd?: number
          agent_finding?: string | null
          agent_next_at?: string
          agent_runs?: number
          agent_started_at?: string | null
          agent_state?: string
          alerted_at?: string | null
          bug_id?: string | null
          closed_at?: string | null
          closed_by?: string | null
          email_if_unseen?: boolean
          error_message?: string | null
          failure_code?: string
          first_failed_at?: string
          id?: string
          language?: string | null
          last_failed_at?: string
          link_key?: string
          message_id?: string | null
          platform?: string
          proposal?: Json | null
          proposal_from?: string | null
          proposal_reason?: string | null
          proposal_recipe_id?: string | null
          recipe_id?: string | null
          status?: string
          tries?: number
          url?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "failed_imports_bug_id_fkey"
            columns: ["bug_id"]
            isOneToOne: false
            referencedRelation: "import_bugs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "failed_imports_closed_by_fkey"
            columns: ["closed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "failed_imports_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "in_app_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "failed_imports_proposal_recipe_id_fkey"
            columns: ["proposal_recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "failed_imports_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "failed_imports_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      feedback: {
        Row: {
          app_version: string | null
          build_number: string | null
          contact_email: string | null
          created_at: string
          device_model: string | null
          id: string
          locale: string | null
          message: string
          os_version: string | null
          platform: string
          source: string
          user_id: string | null
        }
        Insert: {
          app_version?: string | null
          build_number?: string | null
          contact_email?: string | null
          created_at?: string
          device_model?: string | null
          id?: string
          locale?: string | null
          message: string
          os_version?: string | null
          platform: string
          source?: string
          user_id?: string | null
        }
        Update: {
          app_version?: string | null
          build_number?: string | null
          contact_email?: string | null
          created_at?: string
          device_model?: string | null
          id?: string
          locale?: string | null
          message?: string
          os_version?: string | null
          platform?: string
          source?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "feedback_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      guest_ai_usage_daily: {
        Row: {
          action: string
          install_id: string
          updated_at: string
          usage_count: number
          usage_date: string
        }
        Insert: {
          action: string
          install_id: string
          updated_at?: string
          usage_count?: number
          usage_date: string
        }
        Update: {
          action?: string
          install_id?: string
          updated_at?: string
          usage_count?: number
          usage_date?: string
        }
        Relationships: []
      }
      guest_extraction_reservations: {
        Row: {
          compensation_attempts: number
          compensation_last_error: string | null
          compensation_reason: string | null
          compensation_requested_at: string | null
          created_at: string
          finalized_at: string | null
          id: string
          idempotency_key: string
          install_id: string
          refund_reason: string | null
          refunded_at: string | null
          status: string
        }
        Insert: {
          compensation_attempts?: number
          compensation_last_error?: string | null
          compensation_reason?: string | null
          compensation_requested_at?: string | null
          created_at?: string
          finalized_at?: string | null
          id?: string
          idempotency_key: string
          install_id: string
          refund_reason?: string | null
          refunded_at?: string | null
          status?: string
        }
        Update: {
          compensation_attempts?: number
          compensation_last_error?: string | null
          compensation_reason?: string | null
          compensation_requested_at?: string | null
          created_at?: string
          finalized_at?: string | null
          id?: string
          idempotency_key?: string
          install_id?: string
          refund_reason?: string | null
          refunded_at?: string | null
          status?: string
        }
        Relationships: []
      }
      guest_usage: {
        Row: {
          created_at: string
          extract_count: number
          install_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          extract_count?: number
          install_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          extract_count?: number
          install_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      household_activity: {
        Row: {
          actor_id: string | null
          actor_name: string
          created_at: string
          household_id: string
          id: number
          item_count: number
          kind: string
          sent_at: string | null
          subject_id: string | null
          subject_name: string
          updated_at: string
        }
        Insert: {
          actor_id?: string | null
          actor_name?: string
          created_at?: string
          household_id: string
          id?: never
          item_count?: number
          kind: string
          sent_at?: string | null
          subject_id?: string | null
          subject_name?: string
          updated_at?: string
        }
        Update: {
          actor_id?: string | null
          actor_name?: string
          created_at?: string
          household_id?: string
          id?: never
          item_count?: number
          kind?: string
          sent_at?: string | null
          subject_id?: string | null
          subject_name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "household_activity_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "household_activity_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "household_activity_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      household_invites: {
        Row: {
          created_at: string
          created_by: string | null
          expires_at: string
          household_id: string
          id: string
          stopped_at: string | null
          token: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          expires_at: string
          household_id: string
          id?: string
          stopped_at?: string | null
          token: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expires_at?: string
          household_id?: string
          id?: string
          stopped_at?: string | null
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "household_invites_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "household_invites_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      household_members: {
        Row: {
          display_name: string
          going_shopping_sent_at: string | null
          household_id: string
          joined_at: string
          user_id: string
        }
        Insert: {
          display_name?: string
          going_shopping_sent_at?: string | null
          household_id: string
          joined_at?: string
          user_id: string
        }
        Update: {
          display_name?: string
          going_shopping_sent_at?: string | null
          household_id?: string
          joined_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "household_members_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "household_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      households: {
        Row: {
          avatar: string | null
          created_at: string
          household_changed_at: string
          id: string
          list_changed_at: string
          name: string | null
          pantry_changed_at: string
          set_up_at: string | null
          staples: string[]
        }
        Insert: {
          avatar?: string | null
          created_at?: string
          household_changed_at?: string
          id?: string
          list_changed_at?: string
          name?: string | null
          pantry_changed_at?: string
          set_up_at?: string | null
          staples?: string[]
        }
        Update: {
          avatar?: string | null
          created_at?: string
          household_changed_at?: string
          id?: string
          list_changed_at?: string
          name?: string | null
          pantry_changed_at?: string
          set_up_at?: string | null
          staples?: string[]
        }
        Relationships: []
      }
      import_bugs: {
        Row: {
          attempts: number
          closed_at: string | null
          fingerprint: string
          first_seen_at: string
          id: string
          last_seen_at: string
          note: string | null
          pr_url: string | null
          report: Json
          seen: number
          state: string
          taken_at: string | null
        }
        Insert: {
          attempts?: number
          closed_at?: string | null
          fingerprint: string
          first_seen_at?: string
          id?: string
          last_seen_at?: string
          note?: string | null
          pr_url?: string | null
          report: Json
          seen?: number
          state?: string
          taken_at?: string | null
        }
        Update: {
          attempts?: number
          closed_at?: string | null
          fingerprint?: string
          first_seen_at?: string
          id?: string
          last_seen_at?: string
          note?: string | null
          pr_url?: string | null
          report?: Json
          seen?: number
          state?: string
          taken_at?: string | null
        }
        Relationships: []
      }
      in_app_message_receipts: {
        Row: {
          clicked_at: string | null
          clicked_button: string | null
          dismissed_at: string | null
          first_seen_at: string
          last_seen_at: string
          message_id: string
          seen_count: number
          user_id: string
        }
        Insert: {
          clicked_at?: string | null
          clicked_button?: string | null
          dismissed_at?: string | null
          first_seen_at?: string
          last_seen_at?: string
          message_id: string
          seen_count?: number
          user_id: string
        }
        Update: {
          clicked_at?: string | null
          clicked_button?: string | null
          dismissed_at?: string | null
          first_seen_at?: string
          last_seen_at?: string
          message_id?: string
          seen_count?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "in_app_message_receipts_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "in_app_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "in_app_message_receipts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      in_app_messages: {
        Row: {
          banner_position: string | null
          content: Json
          created_at: string
          created_by: string | null
          delay_seconds: number | null
          dismissible: boolean
          ends_at: string | null
          frequency: Json
          icon: string | null
          id: string
          image_url: string | null
          link_url: string | null
          max_shows: number | null
          name: string
          presentation: string
          primary_action: Json | null
          priority: number
          required: boolean
          screens: string[]
          secondary_action: Json | null
          starts_at: string | null
          status: string
          targeting: Json
          tone: string
          updated_at: string
        }
        Insert: {
          banner_position?: string | null
          content: Json
          created_at?: string
          created_by?: string | null
          delay_seconds?: number | null
          dismissible?: boolean
          ends_at?: string | null
          frequency?: Json
          icon?: string | null
          id?: string
          image_url?: string | null
          link_url?: string | null
          max_shows?: number | null
          name: string
          presentation: string
          primary_action?: Json | null
          priority?: number
          required?: boolean
          screens?: string[]
          secondary_action?: Json | null
          starts_at?: string | null
          status?: string
          targeting?: Json
          tone?: string
          updated_at?: string
        }
        Update: {
          banner_position?: string | null
          content?: Json
          created_at?: string
          created_by?: string | null
          delay_seconds?: number | null
          dismissible?: boolean
          ends_at?: string | null
          frequency?: Json
          icon?: string | null
          id?: string
          image_url?: string | null
          link_url?: string | null
          max_shows?: number | null
          name?: string
          presentation?: string
          primary_action?: Json | null
          priority?: number
          required?: boolean
          screens?: string[]
          secondary_action?: Json | null
          starts_at?: string | null
          status?: string
          targeting?: Json
          tone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "in_app_messages_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ingredient_translation_bank: {
        Row: {
          amount_form: string
          language_code: string
          review: string | null
          seen: number
          source_language: string
          source_name: string
          target_name: string
          times: number
          updated_at: string
        }
        Insert: {
          amount_form: string
          language_code: string
          review?: string | null
          seen?: number
          source_language: string
          source_name: string
          target_name: string
          times?: number
          updated_at?: string
        }
        Update: {
          amount_form?: string
          language_code?: string
          review?: string | null
          seen?: number
          source_language?: string
          source_name?: string
          target_name?: string
          times?: number
          updated_at?: string
        }
        Relationships: []
      }
      interaction_events: {
        Row: {
          app_version: string | null
          created_at: string
          guest_install_id: string | null
          id: number
          kind: string
          name: string
          occurred_at: string
          platform: string
          properties: Json
          screen: string | null
          session_id: string
          user_id: string | null
        }
        Insert: {
          app_version?: string | null
          created_at?: string
          guest_install_id?: string | null
          id?: never
          kind: string
          name: string
          occurred_at: string
          platform: string
          properties?: Json
          screen?: string | null
          session_id: string
          user_id?: string | null
        }
        Update: {
          app_version?: string | null
          created_at?: string
          guest_install_id?: string | null
          id?: never
          kind?: string
          name?: string
          occurred_at?: string
          platform?: string
          properties?: Json
          screen?: string | null
          session_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "interaction_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      meal_plan_entries: {
        Row: {
          cooked_at: string | null
          created_at: string
          id: string
          leftover_of: string | null
          locked: boolean
          meal: string
          plan_date: string
          recipe_id: string
          servings: number
          updated_at: string
          user_id: string
        }
        Insert: {
          cooked_at?: string | null
          created_at?: string
          id?: string
          leftover_of?: string | null
          locked?: boolean
          meal: string
          plan_date: string
          recipe_id: string
          servings?: number
          updated_at?: string
          user_id?: string
        }
        Update: {
          cooked_at?: string | null
          created_at?: string
          id?: string
          leftover_of?: string | null
          locked?: boolean
          meal?: string
          plan_date?: string
          recipe_id?: string
          servings?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meal_plan_entries_leftover_of_fkey"
            columns: ["leftover_of"]
            isOneToOne: false
            referencedRelation: "meal_plan_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_plan_entries_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_plan_entries_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      nudge_sends: {
        Row: {
          channel: string
          kind: string
          sent_at: string
          user_id: string
        }
        Insert: {
          channel: string
          kind: string
          sent_at?: string
          user_id: string
        }
        Update: {
          channel?: string
          kind?: string
          sent_at?: string
          user_id?: string
        }
        Relationships: []
      }
      pantry_items: {
        Row: {
          added_at: string
          aisle: string
          brand: string
          household_id: string
          id: string
          last_seen_at: string
          name: string
          name_en: string
          name_key: string | null
          place: string
          source: string
          user_id: string | null
        }
        Insert: {
          added_at?: string
          aisle?: string
          brand?: string
          household_id?: string
          id?: string
          last_seen_at?: string
          name: string
          name_en?: string
          name_key?: string | null
          place: string
          source?: string
          user_id?: string | null
        }
        Update: {
          added_at?: string
          aisle?: string
          brand?: string
          household_id?: string
          id?: string
          last_seen_at?: string
          name?: string
          name_en?: string
          name_key?: string | null
          place?: string
          source?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pantry_items_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pantry_items_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      pantry_scan_photos: {
        Row: {
          created_at: string
          from_phone: boolean
          id: string
          items: Json
          photo_hash: string | null
          place: string
          quality: string
          scan_id: string
          truncated: boolean
          user_id: string
        }
        Insert: {
          created_at?: string
          from_phone?: boolean
          id?: string
          items?: Json
          photo_hash?: string | null
          place: string
          quality: string
          scan_id: string
          truncated?: boolean
          user_id: string
        }
        Update: {
          created_at?: string
          from_phone?: boolean
          id?: string
          items?: Json
          photo_hash?: string | null
          place?: string
          quality?: string
          scan_id?: string
          truncated?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pantry_scan_photos_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      photo_handoffs: {
        Row: {
          closed_at: string | null
          connected_at: string | null
          created_at: string
          expires_at: string
          id: string
          language: string
          photo: string | null
          photo_at: string | null
          photo_mime: string | null
          place: string | null
          purpose: string
          scan_id: string | null
          token_hash: string
          user_id: string
        }
        Insert: {
          closed_at?: string | null
          connected_at?: string | null
          created_at?: string
          expires_at: string
          id?: string
          language?: string
          photo?: string | null
          photo_at?: string | null
          photo_mime?: string | null
          place?: string | null
          purpose: string
          scan_id?: string | null
          token_hash: string
          user_id: string
        }
        Update: {
          closed_at?: string | null
          connected_at?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          language?: string
          photo?: string | null
          photo_at?: string | null
          photo_mime?: string | null
          place?: string | null
          purpose?: string
          scan_id?: string | null
          token_hash?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "photo_handoffs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      preview_remix_usage: {
        Row: {
          remix_count: number
          source_url: string
          updated_at: string
          user_id: string
        }
        Insert: {
          remix_count?: number
          source_url: string
          updated_at?: string
          user_id: string
        }
        Update: {
          remix_count?: number
          source_url?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "preview_remix_usage_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      product_events: {
        Row: {
          country: string | null
          created_at: string
          guest_install_id: string | null
          id: string
          name: string
          properties: Json
          user_id: string | null
        }
        Insert: {
          country?: string | null
          created_at?: string
          guest_install_id?: string | null
          id?: string
          name: string
          properties?: Json
          user_id?: string | null
        }
        Update: {
          country?: string | null
          created_at?: string
          guest_install_id?: string | null
          id?: string
          name?: string
          properties?: Json
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          contribute_to_hub: boolean
          created_at: string
          email: string | null
          email_opt_out: boolean
          free_extracts_used: number
          id: string
          is_admin: boolean
          kitchen: Json
          meal_plan_prefs: Json
          nudges_opt_out: boolean
          push_opt_out: boolean
          subscription_expires_at: string | null
          subscription_status: string
          token_balance: number
          token_pack_notify_at: string | null
        }
        Insert: {
          avatar_url?: string | null
          contribute_to_hub?: boolean
          created_at?: string
          email?: string | null
          email_opt_out?: boolean
          free_extracts_used?: number
          id: string
          is_admin?: boolean
          kitchen?: Json
          meal_plan_prefs?: Json
          nudges_opt_out?: boolean
          push_opt_out?: boolean
          subscription_expires_at?: string | null
          subscription_status?: string
          token_balance?: number
          token_pack_notify_at?: string | null
        }
        Update: {
          avatar_url?: string | null
          contribute_to_hub?: boolean
          created_at?: string
          email?: string | null
          email_opt_out?: boolean
          free_extracts_used?: number
          id?: string
          is_admin?: boolean
          kitchen?: Json
          meal_plan_prefs?: Json
          nudges_opt_out?: boolean
          push_opt_out?: boolean
          subscription_expires_at?: string | null
          subscription_status?: string
          token_balance?: number
          token_pack_notify_at?: string | null
        }
        Relationships: []
      }
      purchase_credit_grants: {
        Row: {
          created_at: string
          credits: number
          event_id: string
          id: string
          metadata: Json
          product_id: string
          provider: string
          revoke_event_id: string | null
          revoked_at: string | null
          revoked_credits: number | null
          transaction_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          credits: number
          event_id: string
          id?: string
          metadata?: Json
          product_id: string
          provider: string
          revoke_event_id?: string | null
          revoked_at?: string | null
          revoked_credits?: number | null
          transaction_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          credits?: number
          event_id?: string
          id?: string
          metadata?: Json
          product_id?: string
          provider?: string
          revoke_event_id?: string | null
          revoked_at?: string | null
          revoked_credits?: number | null
          transaction_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_credit_grants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_refund_markers: {
        Row: {
          created_at: string
          event_id: string | null
          provider: string
          transaction_id: string
        }
        Insert: {
          created_at?: string
          event_id?: string | null
          provider: string
          transaction_id: string
        }
        Update: {
          created_at?: string
          event_id?: string | null
          provider?: string
          transaction_id?: string
        }
        Relationships: []
      }
      purchase_webhook_failures: {
        Row: {
          app_user_id: string | null
          created_at: string
          environment: string | null
          error: string | null
          event_id: string | null
          id: string
          product_id: string | null
          reason: string
          store: string | null
          transaction_id: string | null
        }
        Insert: {
          app_user_id?: string | null
          created_at?: string
          environment?: string | null
          error?: string | null
          event_id?: string | null
          id?: string
          product_id?: string | null
          reason: string
          store?: string | null
          transaction_id?: string | null
        }
        Update: {
          app_user_id?: string | null
          created_at?: string
          environment?: string | null
          error?: string | null
          event_id?: string | null
          id?: string
          product_id?: string | null
          reason?: string
          store?: string | null
          transaction_id?: string | null
        }
        Relationships: []
      }
      push_tokens: {
        Row: {
          created_at: string
          platform: string
          token: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          platform: string
          token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          platform?: string
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_tokens_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      recipe_card_embeddings: {
        Row: {
          card_id: string
          embedding: string
          model: string
          text_key: string
          updated_at: string
        }
        Insert: {
          card_id: string
          embedding: string
          model: string
          text_key: string
          updated_at?: string
        }
        Update: {
          card_id?: string
          embedding?: string
          model?: string
          text_key?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipe_card_embeddings_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "recipe_cards"
            referencedColumns: ["id"]
          },
        ]
      }
      recipe_card_translations: {
        Row: {
          card_id: string
          created_at: string
          ingredients: Json
          instructions: Json
          language_code: string
          title: string
          translation_version: number
        }
        Insert: {
          card_id: string
          created_at?: string
          ingredients?: Json
          instructions?: Json
          language_code: string
          title: string
          translation_version: number
        }
        Update: {
          card_id?: string
          created_at?: string
          ingredients?: Json
          instructions?: Json
          language_code?: string
          title?: string
          translation_version?: number
        }
        Relationships: [
          {
            foreignKeyName: "recipe_card_translations_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "recipe_cards"
            referencedColumns: ["id"]
          },
        ]
      }
      recipe_cards: {
        Row: {
          ai_label: string | null
          amounts_tried_at: string | null
          amounts_tries: number
          appliances: Json | null
          calories: number | null
          canonical_key: string
          canonical_url: string
          check_notes: Json | null
          contains: string[] | null
          cost_estimate: string | null
          courses: string[] | null
          created_at: string
          diets: string[] | null
          effort_level: string | null
          estimated_time_minutes: number | null
          estimates_tried_at: string | null
          extract_hit_count: number
          extraction_source: string | null
          extraction_status: string
          hidden_at: string | null
          hidden_reason: string | null
          id: string
          image_generated: boolean
          image_url: string | null
          ingredients: Json
          instructions: Json
          nutrition: Json | null
          original_url: string
          pieces: Json | null
          platform: string
          public_slug: string
          save_count: number
          servings: number
          source_language: string | null
          source_video_url: string | null
          tags: string[]
          title: string
          treat_for: string[] | null
          updated_at: string
        }
        Insert: {
          ai_label?: string | null
          amounts_tried_at?: string | null
          amounts_tries?: number
          appliances?: Json | null
          calories?: number | null
          canonical_key: string
          canonical_url: string
          check_notes?: Json | null
          contains?: string[] | null
          cost_estimate?: string | null
          courses?: string[] | null
          created_at?: string
          diets?: string[] | null
          effort_level?: string | null
          estimated_time_minutes?: number | null
          estimates_tried_at?: string | null
          extract_hit_count?: number
          extraction_source?: string | null
          extraction_status?: string
          hidden_at?: string | null
          hidden_reason?: string | null
          id?: string
          image_generated?: boolean
          image_url?: string | null
          ingredients?: Json
          instructions?: Json
          nutrition?: Json | null
          original_url: string
          pieces?: Json | null
          platform: string
          public_slug?: string
          save_count?: number
          servings?: number
          source_language?: string | null
          source_video_url?: string | null
          tags?: string[]
          title: string
          treat_for?: string[] | null
          updated_at?: string
        }
        Update: {
          ai_label?: string | null
          amounts_tried_at?: string | null
          amounts_tries?: number
          appliances?: Json | null
          calories?: number | null
          canonical_key?: string
          canonical_url?: string
          check_notes?: Json | null
          contains?: string[] | null
          cost_estimate?: string | null
          courses?: string[] | null
          created_at?: string
          diets?: string[] | null
          effort_level?: string | null
          estimated_time_minutes?: number | null
          estimates_tried_at?: string | null
          extract_hit_count?: number
          extraction_source?: string | null
          extraction_status?: string
          hidden_at?: string | null
          hidden_reason?: string | null
          id?: string
          image_generated?: boolean
          image_url?: string | null
          ingredients?: Json
          instructions?: Json
          nutrition?: Json | null
          original_url?: string
          pieces?: Json | null
          platform?: string
          public_slug?: string
          save_count?: number
          servings?: number
          source_language?: string | null
          source_video_url?: string | null
          tags?: string[]
          title?: string
          treat_for?: string[] | null
          updated_at?: string
        }
        Relationships: []
      }
      recipe_chat_reports: {
        Row: {
          answer: string
          answer_id: string
          answered_at: string | null
          created_at: string
          had_photo: boolean
          id: string
          language_code: string
          model: string
          note: string | null
          outcome: string
          photo: string | null
          question: string
          recipe_kind: string
          recipe_ref: string | null
          recipe_title: string | null
          text_verified: boolean
          user_id: string
        }
        Insert: {
          answer: string
          answer_id: string
          answered_at?: string | null
          created_at?: string
          had_photo?: boolean
          id?: string
          language_code: string
          model: string
          note?: string | null
          outcome: string
          photo?: string | null
          question?: string
          recipe_kind: string
          recipe_ref?: string | null
          recipe_title?: string | null
          text_verified?: boolean
          user_id: string
        }
        Update: {
          answer?: string
          answer_id?: string
          answered_at?: string | null
          created_at?: string
          had_photo?: boolean
          id?: string
          language_code?: string
          model?: string
          note?: string | null
          outcome?: string
          photo?: string | null
          question?: string
          recipe_kind?: string
          recipe_ref?: string | null
          recipe_title?: string | null
          text_verified?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipe_chat_reports_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      recipe_chat_settings: {
        Row: {
          access: string
          id: boolean
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          access?: string
          id?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          access?: string
          id?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "recipe_chat_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      recipe_chat_suggestions: {
        Row: {
          content_key: string
          created_at: string
          language_code: string
          questions: Json
          version: number
        }
        Insert: {
          content_key: string
          created_at?: string
          language_code: string
          questions: Json
          version?: number
        }
        Update: {
          content_key?: string
          created_at?: string
          language_code?: string
          questions?: Json
          version?: number
        }
        Relationships: []
      }
      recipe_chat_votes: {
        Row: {
          answer_id: string
          created_at: string
          had_photo: boolean
          language_code: string
          model: string
          outcome: string
          recipe_kind: string
          updated_at: string
          vote: string
        }
        Insert: {
          answer_id: string
          created_at?: string
          had_photo?: boolean
          language_code: string
          model: string
          outcome: string
          recipe_kind: string
          updated_at?: string
          vote: string
        }
        Update: {
          answer_id?: string
          created_at?: string
          had_photo?: boolean
          language_code?: string
          model?: string
          outcome?: string
          recipe_kind?: string
          updated_at?: string
          vote?: string
        }
        Relationships: []
      }
      recipe_cooks: {
        Row: {
          cooked_at: string
          created_at: string
          id: string
          photo_url: string | null
          recipe_id: string | null
          user_id: string
          verdict: string | null
        }
        Insert: {
          cooked_at: string
          created_at?: string
          id?: string
          photo_url?: string | null
          recipe_id?: string | null
          user_id: string
          verdict?: string | null
        }
        Update: {
          cooked_at?: string
          created_at?: string
          id?: string
          photo_url?: string | null
          recipe_id?: string | null
          user_id?: string
          verdict?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "recipe_cooks_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
        ]
      }
      recipe_diets_pending: {
        Row: {
          check_notes: Json | null
          check_words: Json | null
          courses: string[] | null
          created_at: string
          diets: string[] | null
          ingredient_key: string
          treat_for: string[] | null
          user_id: string
        }
        Insert: {
          check_notes?: Json | null
          check_words?: Json | null
          courses?: string[] | null
          created_at?: string
          diets?: string[] | null
          ingredient_key: string
          treat_for?: string[] | null
          user_id: string
        }
        Update: {
          check_notes?: Json | null
          check_words?: Json | null
          courses?: string[] | null
          created_at?: string
          diets?: string[] | null
          ingredient_key?: string
          treat_for?: string[] | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipe_diets_pending_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      recipe_embeddings: {
        Row: {
          embedding: string
          model: string
          recipe_id: string
          text_key: string
          updated_at: string
          user_id: string
        }
        Insert: {
          embedding: string
          model: string
          recipe_id: string
          text_key: string
          updated_at?: string
          user_id: string
        }
        Update: {
          embedding?: string
          model?: string
          recipe_id?: string
          text_key?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipe_embeddings_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
        ]
      }
      recipe_remix_usage: {
        Row: {
          recipe_id: string
          remix_count: number
          updated_at: string
          user_id: string
        }
        Insert: {
          recipe_id: string
          remix_count?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          recipe_id?: string
          remix_count?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipe_remix_usage_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_remix_usage_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      recipe_share_claims: {
        Row: {
          claimed_by: string
          created_at: string
          recipe_id: string
          token: string
        }
        Insert: {
          claimed_by: string
          created_at?: string
          recipe_id: string
          token: string
        }
        Update: {
          claimed_by?: string
          created_at?: string
          recipe_id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipe_share_claims_claimed_by_fkey"
            columns: ["claimed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_share_claims_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_share_claims_token_fkey"
            columns: ["token"]
            isOneToOne: false
            referencedRelation: "recipe_shares"
            referencedColumns: ["token"]
          },
        ]
      }
      recipe_shares: {
        Row: {
          claim_count: number
          created_at: string
          created_by: string
          revoked_at: string | null
          snapshot: Json
          source_recipe_id: string | null
          token: string
        }
        Insert: {
          claim_count?: number
          created_at?: string
          created_by: string
          revoked_at?: string | null
          snapshot: Json
          source_recipe_id?: string | null
          token: string
        }
        Update: {
          claim_count?: number
          created_at?: string
          created_by?: string
          revoked_at?: string | null
          snapshot?: Json
          source_recipe_id?: string | null
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipe_shares_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_shares_source_recipe_id_fkey"
            columns: ["source_recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
        ]
      }
      recipe_translations: {
        Row: {
          created_at: string
          ingredients: Json
          instructions: Json
          language_code: string
          recipe_id: string
          title: string
          translation_version: number | null
        }
        Insert: {
          created_at?: string
          ingredients?: Json
          instructions?: Json
          language_code: string
          recipe_id: string
          title: string
          translation_version?: number | null
        }
        Update: {
          created_at?: string
          ingredients?: Json
          instructions?: Json
          language_code?: string
          recipe_id?: string
          title?: string
          translation_version?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "recipe_translations_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
        ]
      }
      recipe_translations_pending: {
        Row: {
          content_key: string
          created_at: string
          ingredients: Json
          instructions: Json
          language_code: string
          title: string
          translation_version: number
          user_id: string
        }
        Insert: {
          content_key: string
          created_at?: string
          ingredients?: Json
          instructions?: Json
          language_code: string
          title: string
          translation_version: number
          user_id: string
        }
        Update: {
          content_key?: string
          created_at?: string
          ingredients?: Json
          instructions?: Json
          language_code?: string
          title?: string
          translation_version?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipe_translations_pending_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      recipes: {
        Row: {
          ai_label: string | null
          amounts_tried_at: string | null
          amounts_tries: number
          appliances: Json | null
          calories: number | null
          calories_reasoning: string | null
          check_notes: Json | null
          cook_count: number
          cook_note: string | null
          cook_photo_is_cover: boolean
          cook_photo_url: string | null
          cost_estimate: string | null
          courses: string[] | null
          created_at: string
          diets: string[] | null
          effort_level: string | null
          estimated_time_minutes: number | null
          estimates_tried_at: string | null
          extraction_source: string | null
          extraction_status: string
          id: string
          image_generated: boolean
          image_url: string | null
          ingredients: Json
          inspired_by: Json | null
          instructions: Json
          is_favorite: boolean
          kitchen_adapted_summary: string | null
          kitchen_original: Json | null
          last_cooked_at: string | null
          locked_fields: string[]
          migrated_from_guest: boolean
          missing_fields: string[] | null
          nutrition: Json | null
          original_url: string | null
          own_version: boolean
          pieces: Json | null
          platform: string | null
          recalc_pending: string[]
          recalc_started_at: string | null
          servings: number
          source_language: string | null
          source_video_url: string | null
          tags: string[]
          time_reasoning: string | null
          title: string
          treat_for: string[] | null
          user_id: string
        }
        Insert: {
          ai_label?: string | null
          amounts_tried_at?: string | null
          amounts_tries?: number
          appliances?: Json | null
          calories?: number | null
          calories_reasoning?: string | null
          check_notes?: Json | null
          cook_count?: number
          cook_note?: string | null
          cook_photo_is_cover?: boolean
          cook_photo_url?: string | null
          cost_estimate?: string | null
          courses?: string[] | null
          created_at?: string
          diets?: string[] | null
          effort_level?: string | null
          estimated_time_minutes?: number | null
          estimates_tried_at?: string | null
          extraction_source?: string | null
          extraction_status?: string
          id?: string
          image_generated?: boolean
          image_url?: string | null
          ingredients?: Json
          inspired_by?: Json | null
          instructions?: Json
          is_favorite?: boolean
          kitchen_adapted_summary?: string | null
          kitchen_original?: Json | null
          last_cooked_at?: string | null
          locked_fields?: string[]
          migrated_from_guest?: boolean
          missing_fields?: string[] | null
          nutrition?: Json | null
          original_url?: string | null
          own_version?: boolean
          pieces?: Json | null
          platform?: string | null
          recalc_pending?: string[]
          recalc_started_at?: string | null
          servings?: number
          source_language?: string | null
          source_video_url?: string | null
          tags?: string[]
          time_reasoning?: string | null
          title: string
          treat_for?: string[] | null
          user_id: string
        }
        Update: {
          ai_label?: string | null
          amounts_tried_at?: string | null
          amounts_tries?: number
          appliances?: Json | null
          calories?: number | null
          calories_reasoning?: string | null
          check_notes?: Json | null
          cook_count?: number
          cook_note?: string | null
          cook_photo_is_cover?: boolean
          cook_photo_url?: string | null
          cost_estimate?: string | null
          courses?: string[] | null
          created_at?: string
          diets?: string[] | null
          effort_level?: string | null
          estimated_time_minutes?: number | null
          estimates_tried_at?: string | null
          extraction_source?: string | null
          extraction_status?: string
          id?: string
          image_generated?: boolean
          image_url?: string | null
          ingredients?: Json
          inspired_by?: Json | null
          instructions?: Json
          is_favorite?: boolean
          kitchen_adapted_summary?: string | null
          kitchen_original?: Json | null
          last_cooked_at?: string | null
          locked_fields?: string[]
          migrated_from_guest?: boolean
          missing_fields?: string[] | null
          nutrition?: Json | null
          original_url?: string | null
          own_version?: boolean
          pieces?: Json | null
          platform?: string | null
          recalc_pending?: string[]
          recalc_started_at?: string | null
          servings?: number
          source_language?: string | null
          source_video_url?: string | null
          tags?: string[]
          time_reasoning?: string | null
          title?: string
          treat_for?: string[] | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      remix_results: {
        Row: {
          created_at: string
          partial_takes: Json | null
          request_id: string
          response: Json | null
          user_id: string
        }
        Insert: {
          created_at?: string
          partial_takes?: Json | null
          request_id: string
          response?: Json | null
          user_id: string
        }
        Update: {
          created_at?: string
          partial_takes?: Json | null
          request_id?: string
          response?: Json | null
          user_id?: string
        }
        Relationships: []
      }
      remix_usage_daily: {
        Row: {
          remix_count: number
          updated_at: string
          usage_date: string
          user_id: string
        }
        Insert: {
          remix_count?: number
          updated_at?: string
          usage_date: string
          user_id: string
        }
        Update: {
          remix_count?: number
          updated_at?: string
          usage_date?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "remix_usage_daily_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      request_rate_events: {
        Row: {
          bucket: string
          created_at: string
          id: number
          key: string
          units: number
        }
        Insert: {
          bucket: string
          created_at?: string
          id?: never
          key: string
          units?: number
        }
        Update: {
          bucket?: string
          created_at?: string
          id?: never
          key?: string
          units?: number
        }
        Relationships: []
      }
      shopping_list_items: {
        Row: {
          checked: boolean
          created_at: string
          household_id: string
          id: string
          line_group: string | null
          name: string
          quantity: number | null
          source_recipe_ids: string[] | null
          unit: string | null
          updated_at: string
          user_id: string | null
        }
        Insert: {
          checked?: boolean
          created_at?: string
          household_id?: string
          id?: string
          line_group?: string | null
          name: string
          quantity?: number | null
          source_recipe_ids?: string[] | null
          unit?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          checked?: boolean
          created_at?: string
          household_id?: string
          id?: string
          line_group?: string | null
          name?: string
          quantity?: number | null
          source_recipe_ids?: string[] | null
          unit?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shopping_list_items_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shopping_list_items_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      support_tickets: {
        Row: {
          app_version: string | null
          build_number: string | null
          category: string
          created_at: string
          device_model: string | null
          email: string | null
          id: string
          locale: string | null
          message: string
          os_version: string | null
          platform: string | null
          status: string
          user_id: string | null
        }
        Insert: {
          app_version?: string | null
          build_number?: string | null
          category?: string
          created_at?: string
          device_model?: string | null
          email?: string | null
          id?: string
          locale?: string | null
          message: string
          os_version?: string | null
          platform?: string | null
          status?: string
          user_id?: string | null
        }
        Update: {
          app_version?: string | null
          build_number?: string | null
          category?: string
          created_at?: string
          device_model?: string | null
          email?: string | null
          id?: string
          locale?: string | null
          message?: string
          os_version?: string | null
          platform?: string | null
          status?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "support_tickets_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      token_ledger: {
        Row: {
          balance_after: number
          created_at: string
          delta: number
          id: string
          metadata: Json
          reason: string
          ref_id: string | null
          user_id: string
        }
        Insert: {
          balance_after: number
          created_at?: string
          delta: number
          id?: string
          metadata?: Json
          reason: string
          ref_id?: string | null
          user_id: string
        }
        Update: {
          balance_after?: number
          created_at?: string
          delta?: number
          id?: string
          metadata?: Json
          reason?: string
          ref_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "token_ledger_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_household_invite: {
        Args: { p_display_name: string; p_token: string }
        Returns: Json
      }
      activate_subscription: { Args: { p_user_id?: string }; Returns: string }
      admin_action_log: {
        Args: {
          p_actions?: string[]
          p_background?: boolean
          p_before?: string
          p_before_key?: string
          p_include_admins?: boolean
          p_limit?: number
          p_search?: string
        }
        Returns: Json
      }
      admin_ask_stats: {
        Args: { p_days?: number; p_include_admins?: boolean; p_tz?: string }
        Returns: Json
      }
      admin_collection_share_steps: {
        Args: { p_days?: number; p_include_admins?: boolean; p_tz?: string }
        Returns: Json
      }
      admin_credit_health: { Args: never; Returns: Json }
      admin_dashboard: {
        Args: { p_days?: number; p_include_admins?: boolean; p_tz?: string }
        Returns: Json
      }
      admin_dashboard_insights: {
        Args: { p_days?: number; p_include_admins?: boolean; p_tz?: string }
        Returns: Json
      }
      admin_delete_in_app_message: {
        Args: { p_id: string }
        Returns: undefined
      }
      admin_delete_recipe_chat_report: {
        Args: { p_id: string }
        Returns: boolean
      }
      admin_delete_user: { Args: { p_user_id: string }; Returns: undefined }
      admin_dismiss_failed_import: {
        Args: { p_dismissed?: boolean; p_id: string }
        Returns: undefined
      }
      admin_failed_imports: {
        Args: { p_include_admins?: boolean; p_open?: boolean }
        Returns: Json
      }
      admin_grant_recipe_credits: {
        Args: { p_amount: number; p_reason?: string; p_user_id: string }
        Returns: number
      }
      admin_hidden_recipe_cards: {
        Args: { p_limit?: number }
        Returns: {
          hidden_at: string
          hidden_reason: string
          id: string
          original_url: string
          platform: string
          public_slug: string
          title: string
        }[]
      }
      admin_interaction_session_events: {
        Args: { p_session_id: string }
        Returns: {
          id: number
          kind: string
          name: string
          occurred_at: string
          properties: Json
          screen: string
        }[]
      }
      admin_interaction_sessions: {
        Args: { p_limit?: number; p_search?: string; p_since: string }
        Returns: {
          app_version: string
          auth_events: string[]
          email: string
          guest_install_id: string
          last_at: string
          platform: string
          screen_count: number
          session_id: string
          started_at: string
          tap_count: number
          user_id: string
        }[]
      }
      admin_interaction_top: {
        Args: { p_limit?: number; p_since: string }
        Returns: {
          event_count: number
          kind: string
          name: string
          people: number
        }[]
      }
      admin_list_in_app_messages: {
        Args: { p_id?: string }
        Returns: {
          banner_position: string
          clicked_count: number
          content: Json
          created_at: string
          delay_seconds: number
          dismissed_count: number
          dismissible: boolean
          ends_at: string
          frequency: Json
          icon: string
          id: string
          image_url: string
          link_url: string
          max_shows: number
          name: string
          presentation: string
          primary_action: Json
          priority: number
          required: boolean
          screens: string[]
          secondary_action: Json
          seen_count: number
          starts_at: string
          status: string
          targeting: Json
          tone: string
          updated_at: string
        }[]
      }
      admin_recipe_chat_overview: { Args: { p_days?: number }; Returns: Json }
      admin_recipe_chat_report_photo: {
        Args: { p_id: string }
        Returns: string
      }
      admin_recipe_chat_reports: {
        Args: { p_before?: string; p_limit?: number }
        Returns: Json
      }
      admin_retry_failed_import: { Args: { p_id: string }; Returns: undefined }
      admin_save_in_app_message: { Args: { p_message: Json }; Returns: string }
      admin_send_failed_import: {
        Args: {
          p_content: Json
          p_email_if_unseen?: boolean
          p_id: string
          p_recipe_id: string
        }
        Returns: string
      }
      admin_set_in_app_message_status: {
        Args: { p_id: string; p_status: string }
        Returns: undefined
      }
      admin_set_recipe_card_hidden: {
        Args: { p_card: string; p_hidden?: boolean; p_reason?: string }
        Returns: string
      }
      admin_set_recipe_chat_access: {
        Args: { p_access: string }
        Returns: string
      }
      admin_share_steps: {
        Args: { p_days?: number; p_include_admins?: boolean; p_tz?: string }
        Returns: Json
      }
      admin_take_failed_import_proposal: {
        Args: { p_id: string }
        Returns: string
      }
      admin_user_detail: { Args: { p_user_id: string }; Returns: Json }
      admin_user_flow: {
        Args: { p_before?: string; p_sessions?: number; p_user_id: string }
        Returns: Json
      }
      app_version_parts: { Args: { v: string }; Returns: number[] }
      backfill_recipe_cards: { Args: never; Returns: number }
      call_edge_function: {
        Args: {
          p_body?: Json
          p_function: string
          p_secret_header: string
          p_secret_name: string
        }
        Returns: number
      }
      can_moderate_recipe_cards: { Args: never; Returns: boolean }
      cancel_subscription: { Args: { p_user_id?: string }; Returns: string }
      claim_cover_copy: { Args: never; Returns: string }
      claim_embedding_queue: {
        Args: { p_limit: number }
        Returns: {
          id: string
          ingredients: Json
          instructions: Json
          source: string
          tags: string[]
          text_key: string
          title: string
        }[]
      }
      claim_failed_import: {
        Args: { p_daily_cases: number; p_daily_usd: number }
        Returns: {
          cost_usd: number
          failure_code: string
          id: string
          platform: string
          runs: number
          url: string
        }[]
      }
      claim_recipe_card: { Args: { p_card_id: string }; Returns: string }
      clean_household_staples: {
        Args: { p_staples: string[] }
        Returns: string[]
      }
      close_import_bug: {
        Args: {
          p_id: string
          p_note?: string
          p_outcome: string
          p_pr_url?: string
        }
        Returns: boolean
      }
      compare_app_versions: { Args: { a: string; b: string }; Returns: number }
      copy_card_translations_to_recipes: {
        Args: { p_recipe_ids: string[] }
        Returns: {
          language_code: string
          recipe_id: string
        }[]
      }
      cover_copy_path: { Args: { p_url: string }; Returns: string }
      cover_needs_copies: { Args: { p_path: string }; Returns: boolean }
      covers_without_copies: {
        Args: { p_after?: string; p_limit?: number }
        Returns: {
          path: string
        }[]
      }
      email_cron_secret_matches: {
        Args: { p_secret: string }
        Returns: boolean
      }
      email_set_opt_out: {
        Args: { p_opt_out: boolean; p_token: string; p_user_id: string }
        Returns: boolean
      }
      email_unsubscribe_token: { Args: { p_user_id: string }; Returns: string }
      ensure_user_profile: { Args: { p_user_id?: string }; Returns: string }
      erase_user_personal_data: {
        Args: { p_user_id: string }
        Returns: undefined
      }
      event_recipe_allergens: {
        Args: never
        Returns: {
          contains: string[]
          recipe_id: string
        }[]
      }
      failed_import_followups: {
        Args: { p_limit?: number }
        Returns: {
          content: Json
          email: string
          id: string
          language: string
          unsubscribe_token: string
          user_id: string
        }[]
      }
      failed_import_same_cooks: { Args: { p_id: string }; Returns: number }
      failed_imports_to_alert: {
        Args: { p_limit?: number }
        Returns: {
          agent_finding: string
          agent_state: string
          failure_code: string
          id: string
          platform: string
          recipe_title: string
          same_cooks: number
          tries: number
          url: string
        }[]
      }
      finalize_guest_extraction: {
        Args: { p_install_id: string; p_reservation_id: string }
        Returns: boolean
      }
      finalize_recipe_credit: {
        Args: { p_reservation_id: string; p_user_id: string }
        Returns: boolean
      }
      find_ask_recipe: {
        Args: { p_again?: boolean; p_key: string; p_user_id: string }
        Returns: {
          id: string
          recipe: Json
        }[]
      }
      find_library_recipe_id: {
        Args: { p_card_id: string; p_user_id: string }
        Returns: string
      }
      get_household_invite: { Args: never; Returns: Json }
      get_in_app_messages: {
        Args: { p_app_version: string; p_language: string; p_platform: string }
        Returns: {
          banner_position: string
          clicked_at: string
          clicked_button: string
          content: Json
          delay_seconds: number
          dismissed_at: string
          dismissible: boolean
          first_seen_at: string
          frequency: Json
          icon: string
          id: string
          image_url: string
          last_seen_at: string
          link_url: string
          max_shows: number
          presentation: string
          primary_action: Json
          priority: number
          required: boolean
          screens: string[]
          secondary_action: Json
          seen_count: number
          tone: string
        }[]
      }
      get_my_household: { Args: never; Returns: Json }
      give_ask_recipe: {
        Args: { p_id: string; p_user_id: string }
        Returns: undefined
      }
      grant_purchased_credits: {
        Args: {
          p_amount: number
          p_event_id: string
          p_metadata?: Json
          p_product_id: string
          p_provider: string
          p_transaction_id: string
          p_user_id: string
        }
        Returns: number
      }
      grant_tokens: {
        Args: {
          p_amount: number
          p_metadata?: Json
          p_reason: string
          p_ref_id?: string
          p_user_id: string
        }
        Returns: number
      }
      household_activity_claim: {
        Args: { p_limit?: number; p_now?: string }
        Returns: {
          actor_name: string
          household_name: string
          id: number
          item_count: number
          kind: string
          recipients: Json
          subject_name: string
        }[]
      }
      household_activity_pending: { Args: never; Returns: boolean }
      household_clean_text: {
        Args: { p_max: number; p_text: string }
        Returns: string
      }
      household_ensure: { Args: { p_user: string }; Returns: string }
      household_going_shopping: {
        Args: { p_cooldown_hours?: number; p_now?: string; p_user_id: string }
        Returns: Json
      }
      household_going_shopping_failed: {
        Args: { p_sent_at: string; p_user_id: string }
        Returns: boolean
      }
      household_json: {
        Args: { p_household_id: string; p_me: string }
        Returns: Json
      }
      household_lock_mine: { Args: { p_user: string }; Returns: string }
      household_new_invite: {
        Args: { p_household: string; p_user: string }
        Returns: Json
      }
      household_push_target: {
        Args: { p_role: string; p_user: string }
        Returns: Json
      }
      household_split_off: {
        Args: { p_household: string; p_user: string }
        Returns: string
      }
      household_staples_fit: { Args: { p_staples: string[] }; Returns: boolean }
      hub_avoid_words: { Args: { p_words: string[] }; Returns: string[] }
      hub_card_matches_search: {
        Args: { p_card_id: string; p_search: string; p_title: string }
        Returns: boolean
      }
      hub_cards: {
        Args: {
          p_diets?: string[]
          p_limit?: number
          p_offset?: number
          p_platform?: string
          p_search?: string
          p_sort?: string
          p_tags?: string[]
        }
        Returns: {
          ai_label: string | null
          amounts_tried_at: string | null
          amounts_tries: number
          appliances: Json | null
          calories: number | null
          canonical_key: string
          canonical_url: string
          check_notes: Json | null
          contains: string[] | null
          cost_estimate: string | null
          courses: string[] | null
          created_at: string
          diets: string[] | null
          effort_level: string | null
          estimated_time_minutes: number | null
          estimates_tried_at: string | null
          extract_hit_count: number
          extraction_source: string | null
          extraction_status: string
          hidden_at: string | null
          hidden_reason: string | null
          id: string
          image_generated: boolean
          image_url: string | null
          ingredients: Json
          instructions: Json
          nutrition: Json | null
          original_url: string
          pieces: Json | null
          platform: string
          public_slug: string
          save_count: number
          servings: number
          source_language: string | null
          source_video_url: string | null
          tags: string[]
          title: string
          treat_for: string[] | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "recipe_cards"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      hub_cards_count: {
        Args: {
          p_fits_diets?: string[]
          p_max_minutes?: number
          p_min_protein?: number
          p_platform?: string
          p_search?: string
          p_tags?: string[]
        }
        Returns: number
      }
      hub_cards_for_cook: {
        Args: {
          p_allergens?: string[]
          p_allergy_words?: string[]
          p_diets?: string[]
          p_dislike_words?: string[]
          p_dislikes?: string[]
          p_fits_diets?: string[]
          p_limit?: number
          p_max_minutes?: number
          p_min_protein?: number
          p_offset?: number
          p_platform?: string
          p_search?: string
          p_sort?: string
          p_tags?: string[]
        }
        Returns: {
          ai_label: string | null
          amounts_tried_at: string | null
          amounts_tries: number
          appliances: Json | null
          calories: number | null
          canonical_key: string
          canonical_url: string
          check_notes: Json | null
          contains: string[] | null
          cost_estimate: string | null
          courses: string[] | null
          created_at: string
          diets: string[] | null
          effort_level: string | null
          estimated_time_minutes: number | null
          estimates_tried_at: string | null
          extract_hit_count: number
          extraction_source: string | null
          extraction_status: string
          hidden_at: string | null
          hidden_reason: string | null
          id: string
          image_generated: boolean
          image_url: string | null
          ingredients: Json
          instructions: Json
          nutrition: Json | null
          original_url: string
          pieces: Json | null
          platform: string
          public_slug: string
          save_count: number
          servings: number
          source_language: string | null
          source_video_url: string | null
          tags: string[]
          title: string
          treat_for: string[] | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "recipe_cards"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      hub_popular_tags: {
        Args: { p_limit?: number; p_platform?: string }
        Returns: {
          tag: string
        }[]
      }
      hub_treats: {
        Args: { p_limit?: number; p_offset?: number; p_pet?: string }
        Returns: {
          ai_label: string | null
          amounts_tried_at: string | null
          amounts_tries: number
          appliances: Json | null
          calories: number | null
          canonical_key: string
          canonical_url: string
          check_notes: Json | null
          contains: string[] | null
          cost_estimate: string | null
          courses: string[] | null
          created_at: string
          diets: string[] | null
          effort_level: string | null
          estimated_time_minutes: number | null
          estimates_tried_at: string | null
          extract_hit_count: number
          extraction_source: string | null
          extraction_status: string
          hidden_at: string | null
          hidden_reason: string | null
          id: string
          image_generated: boolean
          image_url: string | null
          ingredients: Json
          instructions: Json
          nutrition: Json | null
          original_url: string
          pieces: Json | null
          platform: string
          public_slug: string
          save_count: number
          servings: number
          source_language: string | null
          source_video_url: string | null
          tags: string[]
          title: string
          treat_for: string[] | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "recipe_cards"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      hub_words_found: {
        Args: { p_text: string; p_words: string[] }
        Returns: number
      }
      in_app_message_action_valid: { Args: { a: Json }; Returns: boolean }
      in_app_message_content_valid: { Args: { c: Json }; Returns: boolean }
      in_app_message_frequency_valid: { Args: { f: Json }; Returns: boolean }
      in_app_message_string_array_valid: {
        Args: { a: Json; p_max: number; p_pattern: string }
        Returns: boolean
      }
      in_app_message_targeting_valid: { Args: { t: Json }; Returns: boolean }
      in_app_message_targets: {
        Args: {
          p_language: string
          p_plan: string
          p_platform: string
          p_user: string
          p_version: string
          t: Json
        }
        Returns: boolean
      }
      ingredient_amount_form: {
        Args: { p_quantity: number; p_unit: string }
        Returns: string
      }
      ingredient_bank_name: { Args: { p_name: string }; Returns: string }
      is_current_user_admin: { Args: never; Returns: boolean }
      is_new_cook: {
        Args: { p_after: string; p_before: string }
        Returns: boolean
      }
      is_subscription_active: { Args: { p_user_id: string }; Returns: boolean }
      keep_ask_recipe: {
        Args: {
          p_dish: string
          p_key: string
          p_language: string
          p_recipe: Json
          p_user_id: string
        }
        Returns: string
      }
      leave_household: { Args: never; Returns: Json }
      library_recipe_for_card: { Args: { p_card_id: string }; Returns: string }
      library_recipe_for_url: {
        Args: { p_platform: string; p_url: string }
        Returns: string
      }
      library_recipes_for_cards: {
        Args: { p_card_ids: string[] }
        Returns: {
          card_id: string
          recipe_id: string
        }[]
      }
      log_interaction_events: {
        Args: {
          p_app_version: string
          p_events: Json
          p_guest_install_id: string
          p_platform: string
          p_session_id: string
        }
        Returns: undefined
      }
      mark_guest_extraction_compensation_pending: {
        Args: {
          p_error?: string
          p_install_id: string
          p_reason: string
          p_reservation_id: string
        }
        Returns: boolean
      }
      mark_recipe_credit_compensation_after_finalize_failure: {
        Args: { p_error?: string; p_reservation_id: string; p_user_id: string }
        Returns: boolean
      }
      mark_recipe_credit_compensation_pending: {
        Args: {
          p_error?: string
          p_reason: string
          p_reservation_id: string
          p_user_id: string
        }
        Returns: boolean
      }
      migrate_guest_shopping_list: {
        Args: { p_items: Json; p_user_id: string }
        Returns: number
      }
      my_household_id: { Args: never; Returns: string }
      nudge_candidates: {
        Args: { p_kind: string; p_limit?: number; p_now?: string }
        Returns: {
          email: string
          email_sent: boolean
          locale: string
          push_sent: boolean
          push_tokens: string[]
          recipe_id: string
          recipe_title: string
          unsubscribe_token: string
          user_id: string
        }[]
      }
      nudge_unsubscribe: {
        Args: { p_token: string; p_user_id: string }
        Returns: boolean
      }
      nudge_unsubscribe_token: { Args: { p_user_id: string }; Returns: string }
      pantry_rescan_candidates: {
        Args: { p_limit?: number; p_now?: string }
        Returns: {
          email: string
          email_sent: boolean
          locale: string
          push_sent: boolean
          push_tokens: string[]
          recipe_id: string
          recipe_title: string
          unsubscribe_token: string
          user_id: string
        }[]
      }
      preview_household_invite: { Args: { p_token: string }; Returns: Json }
      protein_per_serving: {
        Args: { p_calories: number; p_nutrition: Json; p_servings: number }
        Returns: number
      }
      purge_expired_personal_data: { Args: never; Returns: undefined }
      purge_pantry_scratch: { Args: never; Returns: undefined }
      recipe_amounts_version: {
        Args: { p_ingredients: Json; p_servings: number }
        Returns: string
      }
      recipe_card_canonical_key: {
        Args: { p_platform: string; p_url: string }
        Returns: string
      }
      recipe_card_canonical_url: {
        Args: { p_platform: string; p_url: string }
        Returns: string
      }
      recipe_card_canonical_web_url: {
        Args: { p_url: string }
        Returns: string
      }
      recipe_card_public_slug: {
        Args: { p_id: string; p_title: string }
        Returns: string
      }
      recipe_chat_enabled: { Args: { p_app?: string }; Returns: boolean }
      recipe_content_key: {
        Args: { p_ingredients: Json; p_instructions: Json; p_title: string }
        Returns: string
      }
      recipe_has_blank_amounts: {
        Args: { p_ingredients: Json }
        Returns: boolean
      }
      recipe_ingredient_key: { Args: { p_ingredients: Json }; Returns: string }
      recipe_ingredients_within_limits: {
        Args: { p_items: Json; p_require_one: boolean }
        Returns: boolean
      }
      recipe_nutrition_valid: { Args: { p_nutrition: Json }; Returns: boolean }
      recipe_pieces_ok: { Args: { p_pieces: Json }; Returns: boolean }
      recipe_search_key: {
        Args: {
          p_ingredients: Json
          p_instructions: Json
          p_tags: string[]
          p_title: string
        }
        Returns: string
      }
      recipe_steps_within_limits: {
        Args: { p_items: Json; p_require_one: boolean }
        Returns: boolean
      }
      recipe_tags_within_limits: {
        Args: { p_tags: string[] }
        Returns: boolean
      }
      recipe_words: {
        Args: { p_ingredients: Json; p_instructions: Json }
        Returns: Json
      }
      recipes_with_blank_amounts: {
        Args: { p_limit: number; p_table: string }
        Returns: {
          id: string
          ingredients: Json
          instructions: Json
          servings: number
          title: string
          version: string
        }[]
      }
      recipes_without_embedding: {
        Args: {
          p_after?: string
          p_limit?: number
          p_model: string
          p_source: string
        }
        Returns: {
          id: string
          ingredients: Json
          instructions: Json
          source: string
          tags: string[]
          text_key: string
          title: string
        }[]
      }
      record_failed_import: {
        Args: {
          p_error_message?: string
          p_failure_code: string
          p_language?: string
          p_link_key: string
          p_platform: string
          p_url: string
          p_user_id: string
        }
        Returns: undefined
      }
      record_import_bug: {
        Args: { p_case_id: string; p_fingerprint: string; p_report: Json }
        Returns: string
      }
      record_in_app_message_event: {
        Args: { p_button?: string; p_event: string; p_message_id: string }
        Returns: undefined
      }
      refresh_ingredient_translation_bank: { Args: never; Returns: number }
      refund_daily_ai_usage: {
        Args: { p_action: string; p_usage_date: string; p_user_id: string }
        Returns: boolean
      }
      refund_daily_remix: {
        Args: { p_usage_date: string; p_user_id: string }
        Returns: boolean
      }
      refund_guest_daily_ai_usage: {
        Args: { p_action: string; p_install_id: string; p_usage_date: string }
        Returns: boolean
      }
      refund_guest_extraction: {
        Args: {
          p_install_id: string
          p_reason?: string
          p_reservation_id: string
        }
        Returns: boolean
      }
      refund_recipe_credit: {
        Args: { p_reason?: string; p_reservation_id: string; p_user_id: string }
        Returns: boolean
      }
      refund_recipe_credit_after_finalize_failure: {
        Args: { p_reservation_id: string; p_user_id: string }
        Returns: boolean
      }
      refund_recipe_remix: {
        Args: { p_recipe_id?: string; p_source_url?: string; p_user_id: string }
        Returns: boolean
      }
      refund_stale_extraction_reservations: {
        Args: { p_before?: string }
        Returns: Json
      }
      refund_stale_guest_extractions: {
        Args: { p_before?: string }
        Returns: number
      }
      refund_stale_recipe_credits: {
        Args: { p_before?: string }
        Returns: number
      }
      register_push_token: {
        Args: { p_platform: string; p_token: string }
        Returns: undefined
      }
      remember_recipe_check: {
        Args: {
          p_card_id?: string
          p_ingredients: Json
          p_instructions: Json
          p_notes: Json
          p_user_id?: string
        }
        Returns: number
      }
      remember_recipe_diets: {
        Args: { p_diets: string[]; p_ingredients: Json; p_user_id: string }
        Returns: number
      }
      remember_recipe_labels: {
        Args: {
          p_courses?: string[]
          p_diets?: string[]
          p_ingredients: Json
          p_treat_for?: string[]
          p_user_id: string
        }
        Returns: number
      }
      remember_recipe_translations: {
        Args: {
          p_ingredients: Json
          p_instructions: Json
          p_title: string
          p_translations: Json
          p_user_id: string
        }
        Returns: number
      }
      remove_household_member: { Args: { p_user_id: string }; Returns: Json }
      renew_household_invite: { Args: never; Returns: Json }
      reopen_refunded_recipe_credit: {
        Args: {
          p_free_limit?: number
          p_idempotency_key: string
          p_user_id: string
          p_year_month: string
        }
        Returns: Json
      }
      request_ip_key: { Args: never; Returns: string }
      reserve_daily_ai_usage: {
        Args: {
          p_action: string
          p_limit: number
          p_usage_date: string
          p_user_id: string
        }
        Returns: number
      }
      reserve_daily_remix: {
        Args: { p_limit?: number; p_usage_date: string; p_user_id: string }
        Returns: number
      }
      reserve_free_extract: {
        Args: { p_limit?: number; p_user_id: string }
        Returns: number
      }
      reserve_guest_daily_ai_usage: {
        Args: {
          p_action: string
          p_install_id: string
          p_limit: number
          p_usage_date: string
        }
        Returns: number
      }
      reserve_guest_extraction: {
        Args: { p_install_id: string; p_limit?: number }
        Returns: number
      }
      reserve_guest_extraction_v2: {
        Args: {
          p_idempotency_key: string
          p_install_id: string
          p_limit?: number
        }
        Returns: Json
      }
      reserve_monthly_extract: {
        Args: { p_limit?: number; p_user_id: string; p_year_month: string }
        Returns: number
      }
      reserve_recipe_credit: {
        Args: {
          p_free_limit?: number
          p_idempotency_key: string
          p_user_id: string
          p_year_month: string
        }
        Returns: Json
      }
      reserve_recipe_remix: {
        Args: {
          p_limit?: number
          p_recipe_id?: string
          p_source_url?: string
          p_user_id: string
        }
        Returns: number
      }
      revoke_purchased_credits: {
        Args: {
          p_event_id: string
          p_metadata?: Json
          p_provider: string
          p_transaction_id: string
        }
        Returns: number
      }
      save_amount_guesses: {
        Args: {
          p_guesses: Json
          p_id: string
          p_table: string
          p_version: string
        }
        Returns: boolean
      }
      save_recipe_embeddings: {
        Args: { p_model: string; p_rows: Json }
        Returns: number
      }
      search_recipes: {
        Args: {
          p_embedding: string
          p_limit: number
          p_min_score: number
          p_model: string
        }
        Returns: {
          recipe_id: string
          score: number
        }[]
      }
      set_household_staples: {
        Args: { p_previous?: string[]; p_staples: string[] }
        Returns: string[]
      }
      set_my_household_display_name: {
        Args: { p_display_name: string }
        Returns: Json
      }
      set_up_household: {
        Args: { p_avatar: string; p_display_name: string; p_name: string }
        Returns: Json
      }
      shared_collection_copies: {
        Args: { p_token: string; p_user_id: string }
        Returns: {
          copy_id: string
          id: string
          owned_id: string
        }[]
      }
      show_limit: { Args: never; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      spend_tokens: {
        Args: {
          p_amount: number
          p_metadata?: Json
          p_reason: string
          p_ref_id?: string
          p_user_id: string
        }
        Returns: number
      }
      stop_household_invite: { Args: never; Returns: undefined }
      submit_website_feedback: {
        Args: { p_email?: string; p_locale?: string; p_message: string }
        Returns: undefined
      }
      support_email_secret_matches: {
        Args: { p_secret: string }
        Returns: boolean
      }
      take_import_bug: {
        Args: { p_daily: number }
        Returns: {
          id: string
          report: Json
          seen: number
        }[]
      }
      take_rate_limit: {
        Args: {
          p_bucket: string
          p_key: string
          p_max: number
          p_units?: number
          p_window: string
        }
        Returns: boolean
      }
      touch_recipe_card_hit: { Args: { p_card_id: string }; Returns: undefined }
      unregister_push_token: { Args: { p_token: string }; Returns: undefined }
      update_household: {
        Args: { p_avatar: string; p_name: string }
        Returns: Json
      }
      usual_ingredient_names: {
        Args: {
          p_ingredients: Json
          p_language: string
          p_source_language: string
        }
        Returns: {
          line: number
          usual_name: string
        }[]
      }
      wants_amount_guesses: {
        Args: {
          p_calories: number
          p_estimated: string
          p_ingredients: Json
          p_servings: number
          p_source: string
          p_status: string
          p_treat_for: string[]
        }
        Returns: boolean
      }
      welcome_email_candidates: {
        Args: { p_limit?: number }
        Returns: {
          email: string
          locale: string
          unsubscribe_token: string
          user_id: string
        }[]
      }
      with_amount_guesses: {
        Args: { p_guesses: Json; p_ingredients: Json }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const


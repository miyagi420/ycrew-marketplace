export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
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
  public: {
    Tables: {
      applications: {
        Row: {
          cover_text: string | null
          created_at: string
          crew_user_id: string
          expected_rate: number | null
          id: string
          job_id: string
          status: Database["public"]["Enums"]["application_status"]
          updated_at: string
        }
        Insert: {
          cover_text?: string | null
          created_at?: string
          crew_user_id: string
          expected_rate?: number | null
          id?: string
          job_id: string
          status?: Database["public"]["Enums"]["application_status"]
          updated_at?: string
        }
        Update: {
          cover_text?: string | null
          created_at?: string
          crew_user_id?: string
          expected_rate?: number | null
          id?: string
          job_id?: string
          status?: Database["public"]["Enums"]["application_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "applications_crew_user_id_fkey"
            columns: ["crew_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "applications_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      availability: {
        Row: {
          created_at: string
          crew_user_id: string
          end_date: string
          id: string
          location: string | null
          notes: string | null
          start_date: string
        }
        Insert: {
          created_at?: string
          crew_user_id: string
          end_date: string
          id?: string
          location?: string | null
          notes?: string | null
          start_date: string
        }
        Update: {
          created_at?: string
          crew_user_id?: string
          end_date?: string
          id?: string
          location?: string | null
          notes?: string | null
          start_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "availability_crew_user_id_fkey"
            columns: ["crew_user_id"]
            isOneToOne: false
            referencedRelation: "crew_profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      certifications: {
        Row: {
          created_at: string
          crew_user_id: string
          doc_url: string | null
          expiry_date: string | null
          id: string
          issue_date: string | null
          issuer: string | null
          number: string | null
          type: string
          updated_at: string
          verified: boolean
        }
        Insert: {
          created_at?: string
          crew_user_id: string
          doc_url?: string | null
          expiry_date?: string | null
          id?: string
          issue_date?: string | null
          issuer?: string | null
          number?: string | null
          type: string
          updated_at?: string
          verified?: boolean
        }
        Update: {
          created_at?: string
          crew_user_id?: string
          doc_url?: string | null
          expiry_date?: string | null
          id?: string
          issue_date?: string | null
          issuer?: string | null
          number?: string | null
          type?: string
          updated_at?: string
          verified?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "certifications_crew_user_id_fkey"
            columns: ["crew_user_id"]
            isOneToOne: false
            referencedRelation: "crew_profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      crew_locations: {
        Row: {
          country: string | null
          crew_user_id: string
          label: string
          lat: number
          lng: number
          place_id: string | null
          share_with_owners: boolean
          updated_at: string
        }
        Insert: {
          country?: string | null
          crew_user_id: string
          label: string
          lat: number
          lng: number
          place_id?: string | null
          share_with_owners?: boolean
          updated_at?: string
        }
        Update: {
          country?: string | null
          crew_user_id?: string
          label?: string
          lat?: number
          lng?: number
          place_id?: string | null
          share_with_owners?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crew_locations_crew_user_id_fkey"
            columns: ["crew_user_id"]
            isOneToOne: true
            referencedRelation: "crew_profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      crew_profiles: {
        Row: {
          availability_end: string | null
          availability_start: string | null
          bio: string | null
          boat_length_max: number | null
          boat_length_min: number | null
          boat_types: string[]
          created_at: string
          currency: string
          cv_url: string | null
          experience_months: number
          homeport: string | null
          languages: string[]
          min_day_rate: number | null
          min_monthly: number | null
          name: string
          nationality: string | null
          photo_url: string | null
          primary_role: string
          profile_completeness: number
          secondary_roles: string[]
          updated_at: string
          user_id: string
          willingness_to_travel: boolean
        }
        Insert: {
          availability_end?: string | null
          availability_start?: string | null
          bio?: string | null
          boat_length_max?: number | null
          boat_length_min?: number | null
          boat_types?: string[]
          created_at?: string
          currency?: string
          cv_url?: string | null
          experience_months?: number
          homeport?: string | null
          languages?: string[]
          min_day_rate?: number | null
          min_monthly?: number | null
          name?: string
          nationality?: string | null
          photo_url?: string | null
          primary_role?: string
          profile_completeness?: number
          secondary_roles?: string[]
          updated_at?: string
          user_id: string
          willingness_to_travel?: boolean
        }
        Update: {
          availability_end?: string | null
          availability_start?: string | null
          bio?: string | null
          boat_length_max?: number | null
          boat_length_min?: number | null
          boat_types?: string[]
          created_at?: string
          currency?: string
          cv_url?: string | null
          experience_months?: number
          homeport?: string | null
          languages?: string[]
          min_day_rate?: number | null
          min_monthly?: number | null
          name?: string
          nationality?: string | null
          photo_url?: string | null
          primary_role?: string
          profile_completeness?: number
          secondary_roles?: string[]
          updated_at?: string
          user_id?: string
          willingness_to_travel?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "crew_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      job_locations: {
        Row: {
          country: string | null
          job_id: string
          label: string
          lat: number
          lng: number
          place_id: string | null
          source: string
          updated_at: string
        }
        Insert: {
          country?: string | null
          job_id: string
          label: string
          lat: number
          lng: number
          place_id?: string | null
          source?: string
          updated_at?: string
        }
        Update: {
          country?: string | null
          job_id?: string
          label?: string
          lat?: number
          lng?: number
          place_id?: string | null
          source?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_locations_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: true
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      jobs: {
        Row: {
          accommodation: string | null
          closed_at: string | null
          contract_type: Database["public"]["Enums"]["contract_type"]
          created_at: string
          crew_slot_id: string | null
          currency: string
          day_rate: number | null
          description: string | null
          duration_days: number | null
          id: string
          itinerary: string | null
          itinerary_geojson: string | null
          min_exp_months: number | null
          monthly_rate: number | null
          owner_org_id: string
          posted_at: string | null
          requires_cert_types: string[]
          role: string
          start_date: string
          status: Database["public"]["Enums"]["job_status"]
          title: string
          updated_at: string
          vessel_id: string | null
        }
        Insert: {
          accommodation?: string | null
          closed_at?: string | null
          contract_type?: Database["public"]["Enums"]["contract_type"]
          created_at?: string
          crew_slot_id?: string | null
          currency?: string
          day_rate?: number | null
          description?: string | null
          duration_days?: number | null
          id?: string
          itinerary?: string | null
          itinerary_geojson?: string | null
          min_exp_months?: number | null
          monthly_rate?: number | null
          owner_org_id: string
          posted_at?: string | null
          requires_cert_types?: string[]
          role: string
          start_date: string
          status?: Database["public"]["Enums"]["job_status"]
          title: string
          updated_at?: string
          vessel_id?: string | null
        }
        Update: {
          accommodation?: string | null
          closed_at?: string | null
          contract_type?: Database["public"]["Enums"]["contract_type"]
          created_at?: string
          crew_slot_id?: string | null
          currency?: string
          day_rate?: number | null
          description?: string | null
          duration_days?: number | null
          id?: string
          itinerary?: string | null
          itinerary_geojson?: string | null
          min_exp_months?: number | null
          monthly_rate?: number | null
          owner_org_id?: string
          posted_at?: string | null
          requires_cert_types?: string[]
          role?: string
          start_date?: string
          status?: Database["public"]["Enums"]["job_status"]
          title?: string
          updated_at?: string
          vessel_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "jobs_crew_slot_id_fkey"
            columns: ["crew_slot_id"]
            isOneToOne: false
            referencedRelation: "vessel_crew_slots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "jobs_owner_org_id_fkey"
            columns: ["owner_org_id"]
            isOneToOne: false
            referencedRelation: "owner_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "jobs_vessel_id_fkey"
            columns: ["vessel_id"]
            isOneToOne: false
            referencedRelation: "vessels"
            referencedColumns: ["id"]
          },
        ]
      }
      matches: {
        Row: {
          created_at: string
          crew_user_id: string
          id: string
          job_id: string
          reasons: Json
          score: number
        }
        Insert: {
          created_at?: string
          crew_user_id: string
          id?: string
          job_id: string
          reasons?: Json
          score: number
        }
        Update: {
          created_at?: string
          crew_user_id?: string
          id?: string
          job_id?: string
          reasons?: Json
          score?: number
        }
        Relationships: [
          {
            foreignKeyName: "matches_crew_user_id_fkey"
            columns: ["crew_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          body: string
          id: string
          read_at: string | null
          receiver_id: string
          sender_id: string
          sent_at: string
          thread_id: string
        }
        Insert: {
          body: string
          id?: string
          read_at?: string | null
          receiver_id: string
          sender_id: string
          sent_at?: string
          thread_id: string
        }
        Update: {
          body?: string
          id?: string
          read_at?: string | null
          receiver_id?: string
          sender_id?: string
          sent_at?: string
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_receiver_id_fkey"
            columns: ["receiver_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_settings: {
        Row: {
          email_enabled: boolean
          locale: string
          push_enabled: boolean
          updated_at: string
          user_id: string
        }
        Insert: {
          email_enabled?: boolean
          locale?: string
          push_enabled?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          email_enabled?: boolean
          locale?: string
          push_enabled?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_settings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          created_at: string
          id: string
          kind: string
          link: string | null
          params: Json
          read_at: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          kind: string
          link?: string | null
          params?: Json
          read_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          link?: string | null
          params?: Json
          read_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      owner_org_members: {
        Row: {
          created_at: string
          id: string
          org_id: string
          role: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          org_id: string
          role?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          org_id?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "owner_org_members_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "owner_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "owner_org_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      owner_orgs: {
        Row: {
          billing_email: string | null
          created_at: string
          id: string
          name: string
          type: string
          updated_at: string
        }
        Insert: {
          billing_email?: string | null
          created_at?: string
          id?: string
          name: string
          type?: string
          updated_at?: string
        }
        Update: {
          billing_email?: string | null
          created_at?: string
          id?: string
          name?: string
          type?: string
          updated_at?: string
        }
        Relationships: []
      }
      payment_preferences: {
        Row: {
          service_provider: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          service_provider?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          service_provider?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_preferences_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      push_tokens: {
        Row: {
          platform: string | null
          token: string
          updated_at: string
          user_id: string
        }
        Insert: {
          platform?: string | null
          token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          platform?: string | null
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_tokens_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      subscriptions: {
        Row: {
          created_at: string
          id: string
          org_id: string | null
          plan: Database["public"]["Enums"]["subscription_plan"]
          provider_sub_id: string | null
          renewal_date: string | null
          status: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          org_id?: string | null
          plan?: Database["public"]["Enums"]["subscription_plan"]
          provider_sub_id?: string | null
          renewal_date?: string | null
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          org_id?: string | null
          plan?: Database["public"]["Enums"]["subscription_plan"]
          provider_sub_id?: string | null
          renewal_date?: string | null
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: true
            referencedRelation: "owner_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscriptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      support_messages: {
        Row: {
          body: string
          created_at: string
          id: string
          status: string
          subject: string | null
          user_id: string
        }
        Insert: {
          body: string
          created_at?: string
          id?: string
          status?: string
          subject?: string | null
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          status?: string
          subject?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_messages_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      user_blocks: {
        Row: {
          blocked_id: string
          blocker_id: string
          created_at: string
        }
        Insert: {
          blocked_id: string
          blocker_id: string
          created_at?: string
        }
        Update: {
          blocked_id?: string
          blocker_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_blocks_blocked_id_fkey"
            columns: ["blocked_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_blocks_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      user_reports: {
        Row: {
          created_at: string
          details: string | null
          id: string
          reason: string
          reported_id: string | null
          reporter_id: string
          status: string
        }
        Insert: {
          created_at?: string
          details?: string | null
          id?: string
          reason: string
          reported_id?: string | null
          reporter_id: string
          status?: string
        }
        Update: {
          created_at?: string
          details?: string | null
          id?: string
          reason?: string
          reported_id?: string | null
          reporter_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_reports_reported_id_fkey"
            columns: ["reported_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      users: {
        Row: {
          created_at: string
          email: string
          id: string
          role: Database["public"]["Enums"]["role"]
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          email: string
          id: string
          role?: Database["public"]["Enums"]["role"]
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          role?: Database["public"]["Enums"]["role"]
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      verifications: {
        Row: {
          created_at: string
          doc_path: string | null
          id: string
          kyc_provider: string | null
          kyc_provider_id: string | null
          kyc_status: string
          last_reviewed_at: string | null
          notes: string | null
          reviewed_by: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          doc_path?: string | null
          id?: string
          kyc_provider?: string | null
          kyc_provider_id?: string | null
          kyc_status?: string
          last_reviewed_at?: string | null
          notes?: string | null
          reviewed_by?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          doc_path?: string | null
          id?: string
          kyc_provider?: string | null
          kyc_provider_id?: string | null
          kyc_status?: string
          last_reviewed_at?: string | null
          notes?: string | null
          reviewed_by?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "verifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      vessel_crew_slots: {
        Row: {
          created_at: string
          custom_title: string | null
          id: string
          onboard: number
          position: string
          required: number
          updated_at: string
          vessel_id: string
        }
        Insert: {
          created_at?: string
          custom_title?: string | null
          id?: string
          onboard?: number
          position: string
          required: number
          updated_at?: string
          vessel_id: string
        }
        Update: {
          created_at?: string
          custom_title?: string | null
          id?: string
          onboard?: number
          position?: string
          required?: number
          updated_at?: string
          vessel_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vessel_crew_slots_vessel_id_fkey"
            columns: ["vessel_id"]
            isOneToOne: false
            referencedRelation: "vessels"
            referencedColumns: ["id"]
          },
        ]
      }
      vessel_positions: {
        Row: {
          heading: number | null
          job_id: string | null
          label: string | null
          lat: number
          lng: number
          observed_at: string
          source: string
          speed_knots: number | null
          updated_at: string
          vessel_id: string
        }
        Insert: {
          heading?: number | null
          job_id?: string | null
          label?: string | null
          lat: number
          lng: number
          observed_at?: string
          source?: string
          speed_knots?: number | null
          updated_at?: string
          vessel_id: string
        }
        Update: {
          heading?: number | null
          job_id?: string | null
          label?: string | null
          lat?: number
          lng?: number
          observed_at?: string
          source?: string
          speed_knots?: number | null
          updated_at?: string
          vessel_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vessel_positions_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vessel_positions_vessel_id_fkey"
            columns: ["vessel_id"]
            isOneToOne: true
            referencedRelation: "vessels"
            referencedColumns: ["id"]
          },
        ]
      }
      vessels: {
        Row: {
          build_year: number | null
          created_at: string
          flag_state: string | null
          homeport: string | null
          id: string
          length_m: number | null
          max_crew: number | null
          mmsi: string | null
          name: string
          notes: string | null
          operation: string | null
          owner_org_id: string
          type: string
          updated_at: string
        }
        Insert: {
          build_year?: number | null
          created_at?: string
          flag_state?: string | null
          homeport?: string | null
          id?: string
          length_m?: number | null
          max_crew?: number | null
          mmsi?: string | null
          name: string
          notes?: string | null
          operation?: string | null
          owner_org_id: string
          type: string
          updated_at?: string
        }
        Update: {
          build_year?: number | null
          created_at?: string
          flag_state?: string | null
          homeport?: string | null
          id?: string
          length_m?: number | null
          max_crew?: number | null
          mmsi?: string | null
          name?: string
          notes?: string | null
          operation?: string | null
          owner_org_id?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vessels_owner_org_id_fkey"
            columns: ["owner_org_id"]
            isOneToOne: false
            referencedRelation: "owner_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_reports_queue: {
        Args: never
        Returns: {
          created_at: string
          details: string
          id: string
          reason: string
          reported_email: string
          reported_id: string
          reported_name: string
          reported_role: string
          reporter_email: string
          reporter_name: string
          reports_against: number
          status: string
        }[]
      }
      admin_set_inbox_status: {
        Args: { p_closed: boolean; p_id: string; p_kind: string }
        Returns: undefined
      }
      admin_support_queue: {
        Args: never
        Returns: {
          account_role: string
          body: string
          created_at: string
          display_name: string
          email: string
          id: string
          status: string
          subject: string
        }[]
      }
      admin_verification_queue: {
        Args: never
        Returns: {
          account_role: string
          display_name: string
          doc_path: string
          email: string
          kyc_status: string
          notes: string
          submitted_at: string
          user_id: string
        }[]
      }
      can_message: { Args: { p_other: string }; Returns: boolean }
      can_view_crew: { Args: { p_crew: string }; Returns: boolean }
      can_view_crew_cv: { Args: { p_crew: string }; Returns: boolean }
      create_owner_org: {
        Args: { p_name: string; p_type?: string }
        Returns: {
          billing_email: string | null
          created_at: string
          id: string
          name: string
          type: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "owner_orgs"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      current_user_role: {
        Args: never
        Returns: Database["public"]["Enums"]["role"]
      }
      has_applied: { Args: { p_job: string }; Returns: boolean }
      has_conversation_with: { Args: { p_other: string }; Returns: boolean }
      is_admin: { Args: never; Returns: boolean }
      is_blocked_with: { Args: { p_other: string }; Returns: boolean }
      is_end_user: { Args: never; Returns: boolean }
      is_identity_verified: { Args: { p_user: string }; Returns: boolean }
      is_org_member: { Args: { p_org: string }; Returns: boolean }
      is_owner_role: { Args: never; Returns: boolean }
      job_employer_names: {
        Args: { p_jobs: string[] }
        Returns: {
          employer: string
          job_id: string
        }[]
      }
      job_owner: { Args: { p_job: string }; Returns: string }
      notify_user: {
        Args: { p_kind: string; p_link: string; p_params: Json; p_user: string }
        Returns: undefined
      }
      register_push_token: {
        Args: { p_platform?: string; p_token: string }
        Returns: undefined
      }
      review_verification: {
        Args: { p_approve: boolean; p_note?: string; p_user: string }
        Returns: undefined
      }
      shared_crew_cards: {
        Args: { p_crew: string[] }
        Returns: {
          name: string
          primary_role: string
          user_id: string
        }[]
      }
      transition_application: {
        Args: {
          p_application: string
          p_status: Database["public"]["Enums"]["application_status"]
        }
        Returns: {
          cover_text: string | null
          created_at: string
          crew_user_id: string
          expected_rate: number | null
          id: string
          job_id: string
          status: Database["public"]["Enums"]["application_status"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "applications"
          isOneToOne: true
          isSetofReturn: false
        }
      }
    }
    Enums: {
      application_status:
        | "APPLIED"
        | "SHORTLISTED"
        | "INTERVIEW"
        | "OFFER"
        | "REJECTED"
        | "WITHDRAWN"
        | "ACCEPTED"
      contract_type: "DAY" | "SEASONAL" | "PERMANENT"
      job_status: "DRAFT" | "OPEN" | "CLOSED" | "FILLED" | "ARCHIVED"
      role: "CREW" | "OWNER" | "AGENCY" | "ADMIN"
      subscription_plan: "FREE" | "PRO" | "ELITE" | "AGENCY" | "ENTERPRISE"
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      application_status: [
        "APPLIED",
        "SHORTLISTED",
        "INTERVIEW",
        "OFFER",
        "REJECTED",
        "WITHDRAWN",
        "ACCEPTED",
      ],
      contract_type: ["DAY", "SEASONAL", "PERMANENT"],
      job_status: ["DRAFT", "OPEN", "CLOSED", "FILLED", "ARCHIVED"],
      role: ["CREW", "OWNER", "AGENCY", "ADMIN"],
      subscription_plan: ["FREE", "PRO", "ELITE", "AGENCY", "ENTERPRISE"],
    },
  },
} as const


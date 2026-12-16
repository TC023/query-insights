terraform {
  required_version = ">= 1.4"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 7.0"
    }
  }
}

variable "project_id" {
  type = string
}

# ---------- Audit logs ----------
locals {
  # Servicios de Firebase a auditar. Siempre se activan los tres tipos de log.
  # Solo servicios que aparecen en la lista oficial de audit logs de Google Cloud.
  firebase_audit_services = [
    "datastore.googleapis.com",        # Firestore y Datastore; incluye eventos Listen (DATA_READ)
    "firebasedatabase.googleapis.com", # Realtime Database
    "firebaserules.googleapis.com",
    "identitytoolkit.googleapis.com",  # Authentication
    "storage.googleapis.com",          # Cloud Storage for Firebase
    "firebasestorage.googleapis.com",
    "cloudfunctions.googleapis.com",
    "firebase.googleapis.com",
    "firebaseappcheck.googleapis.com",
  ]
  audit_log_types = ["ADMIN_READ", "DATA_READ", "DATA_WRITE"]
}

# ---------- Log bucket ----------
variable "log_bucket_enabled" {
  type    = bool
  default = false
}

variable "log_bucket_id" {
  type    = string
  default = "audit-logs"
}

variable "log_bucket_location" {
  type    = string
  default = "global"
}

variable "log_bucket_retention_days" {
  type    = number
  default = 30
}

variable "log_bucket_analytics" {
  type    = bool
  default = false
}

# Dataset de BigQuery enlazado al bucket (requiere log_bucket_analytics = true)
variable "log_linked_dataset_enabled" {
  type    = bool
  default = false
}

variable "log_linked_dataset_id" {
  type    = string
  default = "audit_logs"
}

provider "google" {
  project = var.project_id
}

# Activa los audit logs de todos los servicios del proyecto.
# Es autoritativo: reemplaza la configuración de auditoría existente para allServices.
resource "google_project_iam_audit_config" "firebase" {
  for_each = toset(local.firebase_audit_services)
  project  = var.project_id
  service  = each.value

  dynamic "audit_log_config" {
    for_each = toset(local.audit_log_types)
    content {
      log_type = audit_log_config.value
    }
  }
}

# Log bucket dedicado en Cloud Logging.
resource "google_logging_project_bucket_config" "audit" {
  count            = var.log_bucket_enabled ? 1 : 0
  project          = var.project_id
  location         = var.log_bucket_location
  bucket_id        = var.log_bucket_id
  retention_days   = var.log_bucket_retention_days
  enable_analytics = var.log_bucket_analytics
}

# Sink que envía los audit logs al bucket.
resource "google_logging_project_sink" "audit" {
  # Los buckets del sistema (_Default, _Required) ya reciben logs por los sinks de Google.
  count       = var.log_bucket_enabled && !startswith(var.log_bucket_id, "_") ? 1 : 0
  project     = var.project_id
  name        = "${var.log_bucket_id}-sink"
  destination = "logging.googleapis.com/${google_logging_project_bucket_config.audit[0].id}"
  filter      = "logName:\"cloudaudit.googleapis.com\""
}

# Dataset enlazado: permite consultar los logs con SQL desde BigQuery.
resource "google_logging_linked_dataset" "audit" {
  count   = var.log_bucket_enabled && var.log_bucket_analytics && var.log_linked_dataset_enabled ? 1 : 0
  link_id = var.log_linked_dataset_id
  bucket  = google_logging_project_bucket_config.audit[0].bucket_id
  parent  = "projects/${var.project_id}"

  location = var.log_bucket_location
}

output "log_bucket" {
  value = var.log_bucket_enabled ? google_logging_project_bucket_config.audit[0].id : null
}

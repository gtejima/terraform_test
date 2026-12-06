variable "aws_region" {
  description = "デプロイ先の AWS リージョン"
  type        = string
  default     = "ap-northeast-1"
}

variable "aws_profile" {
  description = "使用する AWS CLI プロファイル名 (null の場合は環境変数/デフォルトを使用)"
  type        = string
  default     = null
}

variable "allowed_cidrs" {
  description = "サイトへのアクセスを許可する IPv4 アドレス/CIDR のリスト (例: [\"203.0.113.10/32\"])"
  type        = list(string)

  validation {
    condition = length(var.allowed_cidrs) > 0 && alltrue([
      for c in var.allowed_cidrs : can(regex("^\\d{1,3}(\\.\\d{1,3}){3}/\\d{1,2}$", c)) && can(cidrhost(c, 0))
    ])
    error_message = "allowed_cidrs には 1 件以上の IPv4 CIDR (例: 203.0.113.10/32) を指定してください。"
  }
}

variable "project_name" {
  description = "リソース名のプレフィックス (小文字英数字とハイフン)"
  type        = string
  default     = "power-data-viewer"
}

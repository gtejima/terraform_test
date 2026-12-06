output "website_url" {
  description = "フロントエンドの URL"
  value       = "https://${aws_cloudfront_distribution.this.domain_name}"
}

output "data_bucket_name" {
  description = "測定データのアップロード先バケット"
  value       = aws_s3_bucket.data.bucket
}

output "frontend_bucket_name" {
  description = "フロントエンドのバケット"
  value       = aws_s3_bucket.frontend.bucket
}

output "cloudfront_distribution_id" {
  description = "CloudFront ディストリビューション ID"
  value       = aws_cloudfront_distribution.this.id
}

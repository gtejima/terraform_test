# 電流・電圧データビューア (Terraform on AWS)

電流・電圧の測定データ (CSV) を S3 にアップロードし、CloudFront 経由で配信する Web フロントエンドでグラフ表示するプロジェクトです。
261206 16:22 README.mdを編集し、gitを試します。

## 構成

```
 [scripts/upload_data.sh] ──aws s3 cp──▶ S3 (data バケット) /data/*.csv, /data/index.json
                                                │ (OAC)
 ブラウザ ──HTTPS──▶ CloudFront ──/data/*───────┘
                         └──── /* ──(OAC)──▶ S3 (frontend バケット) index.html, app.js, style.css
```

- S3 バケットは 2 つとも**非公開**。CloudFront の OAC (Origin Access Control) 経由でのみ読み取り可能
- `/data/*` はキャッシュ無効なので、アップロード後すぐに画面に反映されます
- CloudFront Function (viewer-request) で**送信元 IP を制限**。`allowed_cidrs` 以外からのアクセスには 403 を返します

```
.
├── terraform/      # インフラ定義 (S3 x2, CloudFront, OAC, バケットポリシー)
├── frontend/       # 静的サイト (Chart.js でグラフ表示)
├── data/           # サンプル測定データ (CSV 5 件)
└── scripts/
    ├── generate_sample_data.py  # サンプル CSV 生成
    ├── preview_local.sh         # AWS を使わずローカルで画面確認 (http://127.0.0.1:8765/)
    └── upload_data.sh           # CSV を S3 にアップロード & index.json 更新
```

---

## 1. Terraform から AWS にアクセスする準備

### 1-1. 必要なツール

| ツール | 確認コマンド |
|---|---|
| Terraform >= 1.5 | `terraform version` |
| AWS CLI v2 | `aws --version` |
| Python 3.15 (`.venv`、サンプル生成・ローカルプレビュー用) | `.venv/bin/python --version` |

Python はプロジェクト直下の仮想環境 `.venv` (Python 3.15) を使います。未作成の場合:

```bash
python3.15 -m venv .venv
```

### 1-2. 認証情報を用意する (どちらか一方)

Terraform の AWS プロバイダーは **AWS CLI と同じ認証情報** (`~/.aws/config`, `~/.aws/credentials`, 環境変数) を使います。
ルートユーザーのアクセスキーは使わないでください。

#### 方法 A: IAM Identity Center (SSO) ― 推奨

一時的な認証情報になるため、キー漏えいリスクが低い方法です。

1. AWS コンソール → **IAM Identity Center** を有効化
2. ユーザーを作成し、許可セット (学習用なら `AdministratorAccess`、本番では最小権限) をアカウントに割り当て
3. ローカルで設定:
   ```bash
   aws configure sso
   # SSO start URL : https://xxxxxxxx.awsapps.com/start  (Identity Center の設定画面に表示)
   # SSO region    : ap-northeast-1
   # CLI default client Region : ap-northeast-1
   # CLI profile name : power-dev   ← 好きな名前
   ```
4. ログイン (セッションが切れたら再実行):
   ```bash
   aws sso login --profile power-dev
   ```

#### 方法 B: IAM ユーザーのアクセスキー ― 手軽

1. AWS コンソール → **IAM** → ユーザー作成 → ポリシーをアタッチ (学習用なら `AdministratorAccess`)
2. 「セキュリティ認証情報」→ **アクセスキーを作成** (用途: CLI)
3. ローカルで設定:
   ```bash
   aws configure --profile power-dev
   # AWS Access Key ID     : AKIA...
   # AWS Secret Access Key : ****
   # Default region name   : ap-northeast-1
   # Default output format : json
   ```

> アクセスキーは Git にコミットしないでください (`.tf` ファイルに直接書かない)。

### 1-3. 接続確認

```bash
export AWS_PROFILE=power-dev
aws sts get-caller-identity   # Account / Arn が表示されれば OK
```

`AWS_PROFILE` を export しておけば Terraform も同じ認証情報を使います。
環境変数を使わない場合は `terraform/terraform.tfvars` に `aws_profile = "power-dev"` を書いても構いません
(`terraform.tfvars.example` をコピーして使用)。

---

## 2. デプロイ

まず閲覧を許可する IP を `terraform/terraform.tfvars` に設定します (必須)。

```bash
cp terraform/terraform.tfvars.example terraform/terraform.tfvars
curl -s https://checkip.amazonaws.com    # 自分のグローバル IP を確認
# terraform.tfvars の allowed_cidrs を編集 (例: ["210.175.152.81/32", "203.0.113.0/24"])
```

IP を追加・変更したときも、tfvars を編集して `terraform apply` するだけで反映されます (IPv4 のみ対応)。

```bash
export AWS_PROFILE=power-dev
cd terraform
terraform init
terraform plan     # 作成されるリソースを確認
terraform apply    # yes で実行 (CloudFront の作成に数分かかります)
```

完了すると URL などが出力されます:

```
website_url          = "https://dxxxxxxxxxxxx.cloudfront.net"
data_bucket_name     = "power-data-viewer-1a2b3c4d-data"
```

## 3. テストデータの作成とアップロード

```bash
cd ..   # プロジェクトルート
# (任意) サンプル CSV を再生成  ※ data/ に 5 件同梱済み
.venv/bin/python scripts/generate_sample_data.py

# data/*.csv をすべて S3 にアップロードし、一覧 index.json を更新
./scripts/upload_data.sh

# 特定のファイルだけ追加する場合
./scripts/upload_data.sh /path/to/my_measurement.csv
```

`website_url` をブラウザで開くと、ファイル選択・統計値 (平均電圧/電流/電力など)・電圧/電流の 2 軸時系列グラフ・V–I 特性グラフ (横軸: 電流、縦軸: 電圧、点の色で時間経過を表示)・データ表が表示されます。

### CSV フォーマット

```csv
timestamp,voltage_V,current_A
2026-12-01T09:00:00,12.014,1.981
```

| サンプル | 内容 |
|---|---|
| sample_01_dc_power_supply | 12V/2A の安定化電源 |
| sample_02_battery_discharge | Li-ion 電池の放電 (4.2V→3.2V) |
| sample_03_motor_startup | 24V モーター起動時の突入電流 |
| sample_04_solar_panel | 日射変動のある太陽光パネル |
| sample_05_load_step | 5V 電源の負荷ステップ応答 |

## 4. 更新・削除

- フロントエンドを変更したら `terraform apply` で再アップロード。CloudFront キャッシュ (最大 24h) を即時反映させたい場合:
  ```bash
  aws cloudfront create-invalidation --distribution-id "$(terraform -chdir=terraform output -raw cloudfront_distribution_id)" --paths "/*"
  ```
- すべて削除 (バケット内のデータも削除されます):
  ```bash
  cd terraform && terraform destroy
  ```

## 費用の目安

S3・CloudFront ともに少量の利用であれば無料利用枠内〜月数円程度です。不要になったら `terraform destroy` してください。

## Test Feature

This change was made in the test-feature branch.
# app.py
from flask import Flask, render_template, jsonify, request, redirect, url_for, flash, current_app
from flask_sqlalchemy import SQLAlchemy
from flask_login import LoginManager, UserMixin, login_user, logout_user, login_required, current_user
from werkzeug.security import generate_password_hash, check_password_hash
import os, sqlite3, json, re
from datetime import datetime

# ------------------------------
# Optional libs & logging
# ------------------------------
import logging
try:
    import openai
except Exception:
    openai = None

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("pxpitch.ai")

BASE_DIR = os.path.abspath(os.path.dirname(__file__))

app = Flask(__name__, static_folder='static', template_folder='templates')
app.config['SECRET_KEY'] = os.environ.get('SECRET_KEY', 'dev-secret')
app.config['SQLALCHEMY_DATABASE_URI'] = f"sqlite:///{os.path.join(BASE_DIR, 'app.db')}"
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False

db = SQLAlchemy(app)
login_manager = LoginManager(app)
login_manager.login_view = 'login'

# ------------------------------
# Runtime AI state (introspection)
# ------------------------------
MODEL_USED = None         # "gpt4all", "openai", "gpt4all_error", "none", etc.
LAST_AI_OUTPUT = None     # last generated raw output (string)
LAST_AI_PROMPT = None     # last prompt used
LAST_AI_TIME = None       # ISO timestamp

# ------------------------------
# MODELS
# ------------------------------
class User(UserMixin, db.Model):
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(40), nullable=False, unique=True)
    email = db.Column(db.String(120), nullable=False, unique=True)
    password_hash = db.Column(db.String(256), nullable=False)
    plan = db.Column(db.String(40), default="starter")

    def set_password(self, password):
        self.password_hash = generate_password_hash(password)

    def check_password(self, password):
        return check_password_hash(self.password_hash, password)


class Product(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('user.id'))
    name = db.Column(db.String(200))
    category = db.Column(db.String(200))
    primary_benefit = db.Column(db.String(400))
    price_range = db.Column(db.String(120))
    sales_channel = db.Column(db.String(200))
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    user = db.relationship('User', backref=db.backref('products', lazy='dynamic'))


class TargetAudience(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('user.id'))
    product_id = db.Column(db.Integer, db.ForeignKey('product.id'))
    name = db.Column(db.String(200))
    details = db.Column(db.Text)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    user = db.relationship('User', backref=db.backref('audiences', lazy='dynamic'))
    product = db.relationship('Product', backref=db.backref('audiences', lazy='dynamic'))


class Pitch(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('user.id'))
    product_id = db.Column(db.Integer, db.ForeignKey('product.id'))
    audience_id = db.Column(db.Integer, db.ForeignKey('target_audience.id'))
    title = db.Column(db.String(300))
    body = db.Column(db.Text)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    user = db.relationship('User')


@login_manager.user_loader
def load_user(uid):
    return User.query.get(int(uid))


# ------------------------------
# DB INIT
# ------------------------------
def ensure_schema():
    db.create_all()


# ------------------------------
# GPT4ALL SETUP
# ------------------------------
GPT_MODEL = None
MODEL_USED = None

try:
    from gpt4all import GPT4All

    model_path = os.path.join(BASE_DIR, "models", "mistral.gguf")
    if os.path.exists(model_path):
        GPT_MODEL = GPT4All(
            model_name="mistral.gguf",
            model_path=os.path.join(BASE_DIR, "models")
        )
        MODEL_USED = "gpt4all"  # initial availability marker
        logger.info("✓ GPT4All loaded from %s", model_path)
    else:
        logger.warning("⚠ Missing model file: %s", model_path)
        GPT_MODEL = None
        MODEL_USED = None

except Exception as e:
    logger.exception("⚠ GPT4All unavailable")
    GPT_MODEL = None
    MODEL_USED = None


# ------------------------------
# GPT WRAPPER
# ------------------------------
from datetime import datetime as _dt

def ai_generate(prompt, max_tokens=350):
    """
    Generate text using GPT4All if available, otherwise optionally fallback to OpenAI.
    Returns: generated string or None.
    Updates MODEL_USED, LAST_AI_OUTPUT, LAST_AI_PROMPT, LAST_AI_TIME.
    """
    global MODEL_USED, LAST_AI_OUTPUT, LAST_AI_PROMPT, LAST_AI_TIME

    LAST_AI_PROMPT = prompt
    LAST_AI_TIME = _dt.utcnow().isoformat()

    # Try GPT4All first if available
    if GPT_MODEL is not None:
        try:
            logger.info("AI -> attempting GPT4All generate (max_tokens=%s)...", max_tokens)
            with GPT_MODEL.chat_session():
                out = GPT_MODEL.generate(prompt, max_tokens=max_tokens)
            if out is None:
                logger.warning("GPT4All returned None (empty output).")
                MODEL_USED = "gpt4all_empty"
                LAST_AI_OUTPUT = None
                # fallthrough to fallback if configured
            else:
                text = out.strip()
                MODEL_USED = "gpt4all"
                LAST_AI_OUTPUT = text
                logger.info("AI -> GPT4All returned %d chars", len(text))
                return text
        except Exception as e:
            logger.exception("GPT4All generate failed: %s", e)
            MODEL_USED = "gpt4all_error"
            LAST_AI_OUTPUT = None
            # continue to fallback if configured
    else:
        logger.info("GPT4All not available, skipping local call.")

    # Optional OpenAI fallback if API key is set and openai lib is present
    openai_key = os.environ.get("OPENAI_API_KEY")
    if openai_key and openai is not None:
        try:
            openai.api_key = openai_key
            logger.info("AI -> attempting OpenAI fallback (gpt-4)...")
            try:
                resp = openai.ChatCompletion.create(
                    model="gpt-4",
                    messages=[{"role": "user", "content": prompt}],
                    max_tokens=max_tokens,
                    temperature=0.2,
                )
                text = resp["choices"][0]["message"]["content"].strip()
            except Exception:
                resp = openai.Completion.create(
                    model="gpt-4",
                    prompt=prompt,
                    max_tokens=max_tokens,
                    temperature=0.2,
                )
                text = resp["choices"][0]["text"].strip()

            MODEL_USED = "openai"
            LAST_AI_OUTPUT = text
            logger.info("AI -> OpenAI returned %d chars", len(text))
            return text
        except Exception as e:
            logger.exception("OpenAI fallback failed: %s", e)
            MODEL_USED = "openai_error"
            LAST_AI_OUTPUT = None
            return None

    # no model available or both failed
    logger.warning("No AI model available or all models failed for prompt.")
    MODEL_USED = MODEL_USED or "none"
    LAST_AI_OUTPUT = None
    return None


# ------------------------------
# Audience generator
# ------------------------------
def generate_audiences_via_ai(name, category, benefit, price, channel):
    prompt = f"""
Generate EXACTLY 3 target audience groups for the product.

Product:
Name: {name}
Category: {category}
Primary benefit: {benefit}
Price range: {price}
Sales channel: {channel}

RETURN ONLY JSON:
[
  {{"title":"", "reason":"", "hooks":["","",""]}},
  ...
]
"""

    raw = ai_generate(prompt)

    if raw:
        try:
            json_text = re.search(r"\[.*\]", raw, re.S).group(0)
            return json.loads(json_text)
        except Exception:
            logger.warning("AI returned non-JSON for audience generation; falling back to defaults. Raw output preview: %s", (raw[:200] + '...') if raw else None)

    return [
        {
            "title": "Professionals who need " + benefit,
            "reason": "They need reliable solutions.",
            "hooks": ["ROI story", "5-min demo", "Customer wins"]
        },
        {
            "title": "Tech-Savvy Early Adopters",
            "reason": "They adopt new tools fast.",
            "hooks": ["Show integrations", "Demo innovation", "Beta access"]
        },
        {
            "title": "Business Decision Makers",
            "reason": "They care about ROI & outcomes.",
            "hooks": ["Case studies", "Exec summary", "Live results demo"]
        }
    ]


# ------------------------------
# ROUTES
# ------------------------------
@app.route('/')
def index():
    # pass model_present to templates so you can show an indicator if desired
    return render_template('marketing/index.html', plans=PLANS, model_present=bool(GPT_MODEL))


# ---------- AUTH ----------
@app.route('/signup', methods=['GET', 'POST'])
def signup():
    if current_user.is_authenticated:
        return redirect(url_for('dashboard'))

    if request.method == 'POST':
        username = request.form['username']
        email = request.form['email'].lower()
        password = request.form['password']
        confirm = request.form['confirm']

        if password != confirm:
            flash("Passwords do not match", "error")
            return redirect(url_for('signup'))

        if User.query.filter((User.username == username) | (User.email == email)).first():
            flash("Username or email already exists", "error")
            return redirect(url_for('signup'))

        u = User(username=username, email=email)
        u.set_password(password)
        db.session.add(u)
        db.session.commit()

        flash("Account created.", "success")
        return redirect(url_for('login'))

    return render_template('auth/signup.html')


@app.route('/login', methods=['GET', 'POST'])
def login():
    if current_user.is_authenticated:
        return redirect(url_for('dashboard'))

    if request.method == 'POST':
        ident = request.form['identifier']
        pwd = request.form['password']
        user = User.query.filter((User.username == ident) | (User.email == ident)).first()

        if user and user.check_password(pwd):
            login_user(user)
            flash(f"Welcome back {user.username}!", "success")
            return redirect(url_for('dashboard'))

        flash("Invalid credentials", "error")

    return render_template('auth/login.html')


@app.route('/logout')
@login_required
def logout():
    logout_user()
    flash("Logged out.", "success")
    return redirect(url_for('index'))


# ---------- PLANS ----------
PLANS = [
    {"id": "starter", "title": "Starter", "price": "€9", "freq": "mo",
     "features": ["5 pitches / mo", "Basic personalization"]},
    {"id": "pro", "title": "Pro", "price": "€29", "freq": "mo",
     "features": ["50 pitches / mo", "Templates & variables"]},
    {"id": "enterprise", "title": "Enterprise", "price": "€99", "freq": "mo",
     "features": ["Unlimited pitches", "Team access", "Analytics"]},
]


@app.route('/subscribe', methods=['POST'])
@login_required
def subscribe():
    plan_id = request.form.get('plan_id')
    allowed = {p['id'] for p in PLANS}

    if plan_id not in allowed:
        flash("Invalid plan selection.", "error")
        return redirect(url_for('dashboard'))

    current_user.plan = plan_id
    db.session.commit()

    flash("Subscription updated!", "success")
    return redirect(url_for('dashboard'))


# ---------- DASHBOARD ----------
@app.route('/dashboard')
@login_required
def dashboard():
    plan_info = next((p for p in PLANS if p['id'] == current_user.plan), None)
    top_plan = PLANS[-1]['id']
    return render_template('dashboard.html', plan=plan_info, top_plan=top_plan, plans=PLANS)


# ---------- TARGET AUDIENCE ----------
@app.route('/target-audience', methods=['GET', 'POST'])
@login_required
def target_audience():
    if request.method == 'POST':
        n = request.form['product_name']
        c = request.form['category']
        b = request.form['primary_benefit']
        p = request.form['price_range']
        ch = request.form['sales_channel']

        product = Product(
            user_id=current_user.id, name=n, category=c,
            primary_benefit=b, price_range=p, sales_channel=ch
        )
        db.session.add(product)
        db.session.commit()

        results = generate_audiences_via_ai(n, c, b, p, ch)

        for a in results:
            ta = TargetAudience(
                user_id=current_user.id,
                product_id=product.id,
                name=a['title'],
                details=json.dumps({"reason": a["reason"], "hooks": a["hooks"]})
            )
            db.session.add(ta)

        db.session.commit()

        flash("Generated & saved audiences!", "success")
        return redirect(url_for('profile'))

    return render_template('target_audience.html')


# ---------- PROFILE ----------
@app.route('/profile')
@login_required
def profile():
    product = Product.query.filter_by(
        user_id=current_user.id
    ).order_by(Product.created_at.desc()).first()

    audiences = TargetAudience.query.filter_by(user_id=current_user.id).all()

    parsed = []
    for a in audiences:
        try:
            det = json.loads(a.details)
        except:
            det = {"reason": a.details, "hooks": []}

        parsed.append({
            "id": a.id,
            "name": a.name,
            "details": det,
            "created_at": a.created_at
        })

    return render_template(
        'profile.html',
        product=product,
        audiences=parsed
    )


# ---------- PITCH BUILDER ----------
@app.route('/pitch-builder', methods=['GET', 'POST'])
@login_required
def pitch_builder():
    product = Product.query.filter_by(user_id=current_user.id).order_by(Product.created_at.desc()).first()
    if not product:
        flash("Create a product first", "error")
        return redirect(url_for('target_audience'))

    audiences = TargetAudience.query.filter_by(user_id=current_user.id).all()

    if request.method == 'POST':
        audience_id = request.form['audience_id']
        title = request.form.get('title', "Generated Pitch")

        audience = TargetAudience.query.filter_by(id=audience_id, user_id=current_user.id).first()
        if not audience:
            flash("Audience not found", "error")
            return redirect(url_for('pitch_builder'))

        try:
            aud_data = json.loads(audience.details)
        except:
            aud_data = {"reason": audience.details}

        prompt = f"""
Write a persuasive pitch for "{product.name}".
Audience: {audience.name}
Reason they care: {aud_data.get('reason')}

Include:
- 4–6 sentence pitch
- Call to action
- 3 bullet features
"""

        ai_output = ai_generate(prompt, max_tokens=250)

        body = ai_output or f"""
{title}

{product.name} helps customers by: {product.primary_benefit}.
Audience: {audience.name}
Reason: {aud_data.get('reason')}

Features:
- Personalization
- Fast setup
- ROI improvement

Call to action: Book a demo.
"""

        pitch = Pitch(
            user_id=current_user.id,
            product_id=product.id,
            audience_id=audience.id,
            title=title,
            body=body
        )
        db.session.add(pitch)
        db.session.commit()

        flash("Pitch created!", "success")
        return redirect(url_for('dashboard'))

    return render_template('pitch_builder.html', product=product, audiences=audiences)


# ------------------------------
# AI / MODEL STATUS endpoint
# ------------------------------
@app.route('/model-status')
def model_status():
    return jsonify({
        "model_present": bool(GPT_MODEL),
        "model_used": MODEL_USED,
        "last_output_preview": (LAST_AI_OUTPUT[:200] + '...') if LAST_AI_OUTPUT else None,
        "last_prompt_preview": (LAST_AI_PROMPT[:200] + '...') if LAST_AI_PROMPT else None,
        "last_time_utc": LAST_AI_TIME
    })


# ------------------------------
# START SERVER
# ------------------------------
if __name__ == "__main__":
    with app.app_context():
        ensure_schema()

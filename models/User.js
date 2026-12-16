const mongoose = require("mongoose");

const ROLES = ["candidate", "recruiter", "admin"];

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
      minlength: [2, "Name must be at least 2 characters"],
      maxlength: [80, "Name must be at most 80 characters"],
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Email format is invalid"],
    },
    password: {
      type: String,
      required: [true, "Password is required"],
      select: false, // never returned by default queries
    },
    role: {
      type: String,
      enum: { values: ROLES, message: "Role must be candidate, recruiter or admin" },
      default: "candidate",
    },
    isActive: { type: Boolean, default: true },
    // Incremented on logout. Tokens carry the version they were issued with, so old tokens stop working.
    tokenVersion: { type: Number, default: 0 },
  },
  { timestamps: true }
);

// Single place that decides what a client may see about a user.
userSchema.methods.toSafeObject = function () {
  return {
    id: this._id.toString(),
    name: this.name,
    email: this.email,
    role: this.role,
    isActive: this.isActive,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

userSchema.statics.ROLES = ROLES;

module.exports = mongoose.model("User", userSchema);

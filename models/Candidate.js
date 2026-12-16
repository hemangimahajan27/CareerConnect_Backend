const mongoose = require("mongoose");

const candidateSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, "Name is required"], trim: true, minlength: 2, maxlength: 80 },
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Email format is invalid"],
    },
    phone: { type: String, trim: true, default: "" },
    position: { type: String, trim: true, default: "" },
    experience: { type: Number, min: 0, max: 50, default: 0 },
    location: { type: String, trim: true, default: "" },
    skills: { type: [String], default: [] },
    status: {
      type: String,
      enum: ["Applied", "Under Review", "Shortlisted", "Interview", "Selected", "Rejected"],
      default: "Applied",
    },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }, // the candidate account this profile belongs to
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }, // staff member who added it manually
  },
  { timestamps: true }
);

candidateSchema.index({ status: 1, createdAt: -1 }); // status filter + newest first
candidateSchema.index({ createdBy: 1 });              // "candidates I added" ownership check
candidateSchema.index({ userId: 1 }, { sparse: true }); // candidate "me" lookup

module.exports = mongoose.model("Candidate", candidateSchema);
